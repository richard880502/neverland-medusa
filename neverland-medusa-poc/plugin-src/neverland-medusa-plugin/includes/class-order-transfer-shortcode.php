<?php
/**
 * [medusa_accept_order_transfer] — the landing page a guest reaches by
 * clicking the "confirm this order transfer" link in the email sent from
 * Medusa's `order.transfer_requested` event (see the Medusa backend's
 * subscribers/order-transfer-requested.ts).
 *
 * No nonce, no login required: the visitor has no WordPress session at all
 * (they may never have had a WordPress account), and possession of the
 * `token` query arg is itself the credential — same justification already
 * used by class-cart-shortcodes.php's render_ecpay_order_result() for the
 * ECPay MerchantTradeNo landing page.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Order_Transfer_Shortcode {

	public function __construct() {
		add_shortcode( 'medusa_accept_order_transfer', array( $this, 'render' ) );
	}

	public function render(): string {
		$order_id = isset( $_GET['order_id'] ) ? sanitize_text_field( wp_unslash( $_GET['order_id'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- possession of the token below is the credential, see docblock above.
		$token    = isset( $_GET['token'] ) ? sanitize_text_field( wp_unslash( $_GET['token'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended

		$success       = false;
		$error_message = '';

		if ( '' === $order_id || '' === $token ) {
			$error_message = __( '這個連結不完整，請確認信件裡的連結沒有被截斷。', 'neverland-medusa' );
		} else {
			$client = new Neverland_Medusa_Client();
			$result = $client->accept_order_transfer( $order_id, $token );

			if ( empty( $result['error'] ) ) {
				$success = true;
			} else {
				$error_message = __( '這個連結已經失效或已經被使用過，請重新提出認領要求。', 'neverland-medusa' );
			}
		}

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/accept-order-transfer.php';
		return (string) ob_get_clean();
	}
}
