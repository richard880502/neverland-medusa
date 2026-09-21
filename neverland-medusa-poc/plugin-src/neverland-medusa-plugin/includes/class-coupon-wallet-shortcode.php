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

		// 可使用／已使用／已失效三個分頁改成點擊切換（不佔三倍版面高度)，
		// 沿用 class-member-popup-widget.php 已經在用的 panel-toggle.js
		// `data-nvmd-tab`/`data-nvmd-tab-panel` 這套腳本，不是另外寫一份。
		// 站台頁首本來就有 Member Popup 這個 Elementor widget 會載入同一支
		// 腳本，但這裡直接掛號、不假設頁首一定在——同一個 handle 只會真的
		// 送出一次，wp_enqueue_script 本身會處理重複註冊。
		wp_enqueue_script(
			'neverland-medusa-panel-toggle',
			NEVERLAND_MEDUSA_URL . 'assets/js/panel-toggle.js',
			array(),
			(string) filemtime( NEVERLAND_MEDUSA_PATH . 'assets/js/panel-toggle.js' ),
			true
		);

		$session = new Neverland_Medusa_Member_Session();
		$token   = $session->get_token();

		if ( '' === $token ) {
			return '<p class="neverland-medusa-notice">' .
				esc_html__( '請先登入以查看您的優惠券。', 'neverland-medusa' ) .
				'</p>';
		}

		$client = new Neverland_Medusa_Client();
		$result = $client->list_coupon_wallet( $token );

		// 401（token 過期)跟 404（token 仍有效,但指向的顧客帳號已經被
		// 刪除——跟 class-cart-controller.php::maybe_attach_member() 的
		// 說明是同一種情況)都代表這個 session 回不去了，一併清掉，見
		// 2026-09-21 修的購物車 customer_id 失效問題，同一組成因。
		if ( ! empty( $result['code'] ) && in_array( (int) $result['code'], array( 401, 404 ), true ) ) {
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
