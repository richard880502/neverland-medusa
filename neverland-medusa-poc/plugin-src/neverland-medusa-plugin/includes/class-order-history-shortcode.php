<?php
/**
 * [medusa_order_history] shortcode (Phase 4, Task N).
 *
 * Replaces WooCommerce's "我的帳號 → 訂單" block with orders returned by
 * Medusa's customer-scoped Store API. The browser only holds an opaque
 * WordPress BFF session id; the Medusa JWT remains server-side.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Order_History_Shortcode {

	public function __construct() {
		add_shortcode( 'medusa_order_history', array( $this, 'render' ) );
	}

	public function render(): string {
		$session = new Neverland_Medusa_Member_Session();
		$token   = $session->get_token();

		if ( '' === $token ) {
			return '<p class="neverland-medusa-notice">' .
				esc_html__( '請先登入以查看您的訂單記錄。', 'neverland-medusa' ) .
				'</p>';
		}

		$client = new Neverland_Medusa_Client();
		$result = $client->get_customer_orders( $token );

		if ( ! empty( $result['code'] ) && 401 === (int) $result['code'] ) {
			$session->destroy();
			return '<p class="neverland-medusa-notice">' .
				esc_html__( '登入已逾時，請重新登入。', 'neverland-medusa' ) .
				'</p>';
		}

		// Used by the "claim an old guest order" form further down in the
		// template — sends the visitor back to this same page after
		// submitting, same "scheme + host + request URI" pattern as
		// Neverland_Medusa_Member_Controller::current_url() (private there,
		// so duplicated here).
		$scheme      = is_ssl() ? 'https://' : 'http://';
		$host        = isset( $_SERVER['HTTP_HOST'] ) ? sanitize_text_field( wp_unslash( $_SERVER['HTTP_HOST'] ) ) : wp_parse_url( home_url(), PHP_URL_HOST );
		$uri         = isset( $_SERVER['REQUEST_URI'] ) ? wp_unslash( $_SERVER['REQUEST_URI'] ) : '/';
		$redirect_to = esc_url_raw( $scheme . $host . $uri );

		// Both the claim-order and request-cancellation forms further down
		// redirect back to this exact page (see $redirect_to above), so this
		// is where their `nvmd_member_notice`/`nvmd_member_msg` query args
		// land — same read pattern as templates/member-account.php.
		$notice     = isset( $_GET['nvmd_member_notice'] ) ? sanitize_key( wp_unslash( $_GET['nvmd_member_notice'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$notice_msg = isset( $_GET['nvmd_member_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_member_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/order-history.php';
		return (string) ob_get_clean();
	}
}
