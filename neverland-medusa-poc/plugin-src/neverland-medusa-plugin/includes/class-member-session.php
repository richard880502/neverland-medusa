<?php
/**
 * Server-side Medusa customer session for the WordPress BFF.
 *
 * The browser only receives an opaque random session id. The Medusa JWT is
 * encrypted with the WordPress auth salt before it is stored in a transient,
 * so it is never exposed to page HTML or localStorage.
 *
 * 2026-11-22：會員「很容易被登出」修正，兩件事：
 *
 * 1. Transient 前綴從 `nvmd_auth_` 改成 `nvmdsess_`。舊前綴剛好落在
 *    Neverland_Medusa_Client::CACHE_PREFIX（`nvmd_`）底下，而
 *    flush_cache() 會用 SQL 刪掉所有 `_transient_nvmd_%`——商品／庫存
 *    webhook（每張訂單扣庫存都會觸發）一清快取，沒有 Redis 物件快取的
 *    環境就把所有會員一起登出。`nvmdsess_` 的第五個字元不是底線，不會被
 *    `nvmd\_%` 比對到。舊前綴的 session 在下一次請求時自動搬過來，
 *    不會因為部署這個版本而登出現有會員。
 *
 * 2. 原本固定 12 小時一到就登出、不管有沒有在用。改成滑動期限：
 *    每次瀏覽（最多每 RENEW_INTERVAL 一次）把期限往後推 IDLE_TTL，
 *    Medusa JWT 剩不到一半效期時順便用 /auth/token/refresh 換新，
 *    但從登入起最多 ABSOLUTE_TTL 一定要重新登入。續期在 `init` 做
 *    （見 maybe_renew()），那時還沒輸出任何內容，才能重送 cookie。
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Member_Session {

	const COOKIE_NAME             = 'nvmd_member_session';
	const TRANSIENT_PREFIX        = 'nvmdsess_';
	const LEGACY_TRANSIENT_PREFIX = 'nvmd_auth_';

	/** Logged out after this long without any visit. */
	const IDLE_TTL = 7 * DAY_IN_SECONDS;

	/** Logged out this long after login, however active. */
	const ABSOLUTE_TTL = 30 * DAY_IN_SECONDS;

	/** Re-write the transient/cookie (and maybe refresh the JWT) at most this often. */
	const RENEW_INTERVAL = HOUR_IN_SECONDS;

	/**
	 * Hooked on `init` by the plugin bootstrap.
	 */
	public static function register_renewal() {
		add_action( 'init', array( new self(), 'maybe_renew' ), 1 );
	}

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

		$now = time();
		if ( ! $this->save( $session_id, $token, $now, $now ) ) {
			return false;
		}

		$this->set_cookie( $session_id, $this->cookie_expiry( $now, $now ) );
		$_COOKIE[ self::COOKIE_NAME ] = $session_id;

		return true;
	}

	/**
	 * Sliding renewal. Runs on `init`, before any output, so it can re-send
	 * the cookie. Cheap on most requests: only reads the transient, and only
	 * writes once per RENEW_INTERVAL.
	 */
	public function maybe_renew() {
		$session_id = $this->get_session_id();
		if ( '' === $session_id || headers_sent() ) {
			return;
		}

		$record = $this->load( $session_id );
		if ( null === $record ) {
			$this->clear_cookie();
			return;
		}

		$now = time();
		if ( $now - $record['created'] >= self::ABSOLUTE_TTL ) {
			$this->destroy();
			return;
		}

		if ( empty( $record['migrated'] ) && $now - $record['renewed'] < self::RENEW_INTERVAL ) {
			return;
		}

		$token = $this->decrypt( $record['token'] );
		if ( '' === $token ) {
			$this->destroy();
			return;
		}

		if ( $this->token_needs_refresh( $token, $now ) ) {
			$result = ( new Neverland_Medusa_Client() )->refresh_customer_token( $token );
			if ( ! empty( $result['token'] ) && is_string( $result['token'] ) ) {
				$token = $result['token'];
			} elseif ( ! empty( $result['code'] ) && 401 === (int) $result['code'] ) {
				// Token already expired or revoked: the session can't be saved.
				$this->destroy();
				return;
			}
			// Any other failure (network, 5xx): keep the old token and retry
			// at the next renewal instead of logging the customer out.
		}

		if ( $this->save( $session_id, $token, $record['created'], $now ) ) {
			$this->set_cookie( $session_id, $this->cookie_expiry( $record['created'], $now ) );
		}
	}

	/**
	 * @return string
	 */
	public function get_token(): string {
		$session_id = $this->get_session_id();
		if ( '' === $session_id ) {
			return '';
		}

		$record = $this->load( $session_id );
		if ( null === $record ) {
			$this->clear_cookie();
			return '';
		}

		$token = $this->decrypt( $record['token'] );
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
			delete_transient( $this->legacy_transient_key( $session_id ) );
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

	private function legacy_transient_key( string $session_id ): string {
		return self::LEGACY_TRANSIENT_PREFIX . hash( 'sha256', $session_id );
	}

	/**
	 * @return bool
	 */
	private function save( string $session_id, string $token, int $created, int $renewed ): bool {
		$encrypted = $this->encrypt( $token );
		if ( ! $encrypted ) {
			return false;
		}

		$ttl = min( self::IDLE_TTL, max( 1, $created + self::ABSOLUTE_TTL - $renewed ) );

		return (bool) set_transient(
			$this->transient_key( $session_id ),
			array(
				'token'   => $encrypted,
				'created' => $created,
				'renewed' => $renewed,
			),
			$ttl
		);
	}

	/**
	 * Reads the session record, transparently migrating one stored under the
	 * legacy prefix (a bare encrypted string with a 12-hour TTL).
	 *
	 * @return array{token:string,created:int,renewed:int,migrated?:bool}|null
	 */
	private function load( string $session_id ) {
		$record = get_transient( $this->transient_key( $session_id ) );
		if ( is_array( $record ) && ! empty( $record['token'] ) && is_string( $record['token'] ) ) {
			return array(
				'token'   => $record['token'],
				'created' => (int) ( $record['created'] ?? 0 ),
				'renewed' => (int) ( $record['renewed'] ?? 0 ),
			);
		}

		$legacy = get_transient( $this->legacy_transient_key( $session_id ) );
		if ( ! is_string( $legacy ) || '' === $legacy ) {
			return null;
		}

		$token = $this->decrypt( $legacy );
		if ( '' === $token ) {
			return null;
		}

		$now = time();
		if ( ! $this->save( $session_id, $token, $now, $now ) ) {
			return null;
		}
		delete_transient( $this->legacy_transient_key( $session_id ) );

		return array(
			'token'    => $legacy,
			'created'  => $now,
			'renewed'  => 0,
			'migrated' => true,
		);
	}

	private function cookie_expiry( int $created, int $renewed ): int {
		return min( $renewed + self::IDLE_TTL, $created + self::ABSOLUTE_TTL );
	}

	/**
	 * True once less than half of the JWT's lifetime remains. Reads the
	 * claims without verifying the signature: this only decides *when* to ask
	 * Medusa for a new token, Medusa still verifies the old one.
	 */
	private function token_needs_refresh( string $token, int $now ): bool {
		$parts = explode( '.', $token );
		if ( count( $parts ) < 2 ) {
			return false;
		}

		$claims = json_decode( (string) base64_decode( strtr( $parts[1], '-_', '+/' ) ), true );
		if ( ! is_array( $claims ) || empty( $claims['exp'] ) ) {
			return false;
		}

		$exp = (int) $claims['exp'];
		$iat = ! empty( $claims['iat'] ) ? (int) $claims['iat'] : $exp - DAY_IN_SECONDS;

		return ( $exp - $now ) < ( $exp - $iat ) / 2;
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
