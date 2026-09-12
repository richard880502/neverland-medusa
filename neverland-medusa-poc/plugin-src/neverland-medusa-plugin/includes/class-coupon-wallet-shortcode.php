<?php
/**
 * [medusa_coupon_wallet] — 會員的優惠券錢包：自己輸入代碼領取，分頁顯示
 * 可使用／已使用／已失效三組。結構照抄 class-order-history-shortcode.php。
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Coupon_Wallet_Shortcode {

	public function __construct() {
		add_shortcode( 'medusa_coupon_wallet', array( $this, 'render' ) );
	}

	public function render(): string {
		wp_enqueue_style( 'neverland-medusa-widget' );

		$session = new Neverland_Medusa_Member_Session();
		$token   = $session->get_token();

		if ( '' === $token ) {
			return '<p class="neverland-medusa-notice">' .
				esc_html__( '請先登入以查看您的優惠券。', 'neverland-medusa' ) .
				'</p>';
		}

		$client = new Neverland_Medusa_Client();
		$result = $client->list_coupon_wallet( $token );

		if ( ! empty( $result['code'] ) && 401 === (int) $result['code'] ) {
			$session->destroy();
			return '<p class="neverland-medusa-notice">' .
				esc_html__( '登入已逾時，請重新登入。', 'neverland-medusa' ) .
				'</p>';
		}

		// 跟 templates/member-account.php / order-history.php 同一個
		// `nvmd_member_notice`/`nvmd_member_msg` 查詢參數慣例——領取表單
		// 送出後導回這頁時用這兩個參數帶通知訊息。
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- 純讀取通知參數，不是狀態改變。
		$notice = isset( $_GET['nvmd_member_notice'] ) ? sanitize_key( wp_unslash( $_GET['nvmd_member_notice'] ) ) : '';
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$notice_msg = isset( $_GET['nvmd_member_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_member_msg'] ) ) : '';

		// 領取表單送出後要導回這一頁——同一個 scheme+host+request URI 組法，
		// 跟 class-order-history-shortcode.php 的 $redirect_to 一致。
		$scheme      = is_ssl() ? 'https://' : 'http://';
		$host        = isset( $_SERVER['HTTP_HOST'] ) ? sanitize_text_field( wp_unslash( $_SERVER['HTTP_HOST'] ) ) : wp_parse_url( home_url(), PHP_URL_HOST );
		$uri         = isset( $_SERVER['REQUEST_URI'] ) ? wp_unslash( $_SERVER['REQUEST_URI'] ) : '/';
		$redirect_to = esc_url_raw( $scheme . $host . $uri );

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/coupon-wallet.php';
		return (string) ob_get_clean();
	}
}
