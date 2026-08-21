<?php
/**
 * Server-side Medusa customer session for the WordPress BFF.
 *
 * The browser only receives an opaque random session id. The Medusa JWT is
 * encrypted with the WordPress auth salt before it is stored in a transient,
 * so it is never exposed to page HTML or localStorage.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Member_Session {

	const COOKIE_NAME      = 'nvmd_member_session';
	const TRANSIENT_PREFIX = 'nvmd_auth_';
	const TTL              = 12 * HOUR_IN_SECONDS;

	/**
	 * @param string $token Medusa customer JWT.
	 * @return bool
	 */
	public function start( string $token ): bool {
		if ( '' === $token || ! function_exists( 'openssl_encrypt' ) ) {
			return false;
		}

		$this->destroy();

		try {
			$session_id = $this->base64url_encode( random_bytes( 32 ) );
		} catch ( Exception $exception ) {
			return false;
		}

		$encrypted = $this->encrypt( $token );
		if ( ! $encrypted ) {
			return false;
		}

		set_transient( $this->transient_key( $session_id ), $encrypted, self::TTL );
		$this->set_cookie( $session_id, time() + self::TTL );
		$_COOKIE[ self::COOKIE_NAME ] = $session_id;

		return true;
	}

	/**
	 * @return string
	 */
	public function get_token(): string {
		$session_id = $this->get_session_id();
		if ( '' === $session_id ) {
			return '';
		}

		$encrypted = get_transient( $this->transient_key( $session_id ) );
		if ( ! is_string( $encrypted ) || '' === $encrypted ) {
			$this->clear_cookie();
			return '';
		}

		$token = $this->decrypt( $encrypted );
		if ( '' === $token ) {
			$this->destroy();
			return '';
		}

		return $token;
	}

	public function destroy() {
		$session_id = $this->get_session_id();
		if ( '' !== $session_id ) {
			delete_transient( $this->transient_key( $session_id ) );
		}

		$this->clear_cookie();
	}

	/**
	 * @return string
	 */
	private function get_session_id(): string {
		if ( empty( $_COOKIE[ self::COOKIE_NAME ] ) ) {
			return '';
		}

		$session_id = sanitize_text_field( wp_unslash( $_COOKIE[ self::COOKIE_NAME ] ) );
		return preg_match( '/^[A-Za-z0-9_-]{40,60}$/', $session_id ) ? $session_id : '';
	}

	private function transient_key( string $session_id ): string {
		return self::TRANSIENT_PREFIX . hash( 'sha256', $session_id );
	}

	private function set_cookie( string $value, int $expires ) {
		setcookie(
			self::COOKIE_NAME,
			$value,
			array(
				'expires'  => $expires,
				'path'     => '/',
				'domain'   => defined( 'COOKIE_DOMAIN' ) ? COOKIE_DOMAIN : '',
				'secure'   => is_ssl(),
				'httponly' => true,
				'samesite' => 'Lax',
			)
		);
	}

	private function clear_cookie() {
		$this->set_cookie( '', time() - YEAR_IN_SECONDS );
		unset( $_COOKIE[ self::COOKIE_NAME ] );
	}

	/**
	 * @return string|false
	 */
	private function encrypt( string $plaintext ) {
		try {
			$iv = random_bytes( 12 );
		} catch ( Exception $exception ) {
			return false;
		}

		$tag        = '';
		$ciphertext = openssl_encrypt(
			$plaintext,
			'aes-256-gcm',
			$this->encryption_key(),
			OPENSSL_RAW_DATA,
			$iv,
			$tag
		);

		if ( false === $ciphertext ) {
			return false;
		}

		return base64_encode( $iv . $tag . $ciphertext );
	}

	private function decrypt( string $payload ): string {
		$decoded = base64_decode( $payload, true );
		if ( false === $decoded || strlen( $decoded ) < 29 ) {
			return '';
		}

		$iv         = substr( $decoded, 0, 12 );
		$tag        = substr( $decoded, 12, 16 );
		$ciphertext = substr( $decoded, 28 );
		$plaintext  = openssl_decrypt(
			$ciphertext,
			'aes-256-gcm',
			$this->encryption_key(),
			OPENSSL_RAW_DATA,
			$iv,
			$tag
		);

		return is_string( $plaintext ) ? $plaintext : '';
	}

	private function encryption_key(): string {
		return hash( 'sha256', wp_salt( 'auth' ), true );
	}

	private function base64url_encode( string $value ): string {
		return rtrim( strtr( base64_encode( $value ), '+/', '-_' ), '=' );
	}
}
