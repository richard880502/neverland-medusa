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

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/order-history.php';
		return (string) ob_get_clean();
	}
}
