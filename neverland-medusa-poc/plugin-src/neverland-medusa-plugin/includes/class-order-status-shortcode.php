<?php
/**
 * [medusa_order_status] — 訪客訂單查詢：輸入訂單編號 + 當初結帳用的
 * email，不需要登入就能直接看到訂單目前狀態（付款/出貨進度、品項）。
 *
 * 在這個功能之前，訪客結完帳一旦離開確認頁，系統上完全沒有任何自助查詢
 * 管道（確認信裡也沒有附連結，見 2026-09-08 的調查）——這個短代碼補上這
 * 個缺口，做法比照 Apple 官網「Check Order Status」同一種「訂單編號 +
 * email 直接顯示狀態」的體驗。
 *
 * 用 GET 而不是 admin-post.php 的 POST + redirect：這是純讀取、沒有任何
 * 副作用的查詢，GET 讓結果網址可以被收藏/分享（例如客人想把查詢結果傳給
 * 家人看貨到了沒），不需要 nonce（跟 class-order-transfer-shortcode.php
 * 同一個「持有訂單編號+email 本身就是憑證」的道理，見該檔案docblock）。
 *
 * 跟 handle_claim_order() 的「認領」表單不同：這裡不管訂單有沒有被領過、
 * 有沒有取消，符合條件就直接顯示狀態——真正的查詢邏輯（含這個差異的原因）
 * 在後端 workflows/lookup-order-status.ts 的說明。
 *
 * 2026-09-11：已登入會員從「訂單記錄」（[medusa_order_history]）點進來
 * 這裡時，不再顯示上面那個「輸入訂單編號+email」查詢表單——那個表單是給
 * 完全不認識、沒有帳號的訪客用的，會員自己點連結進來時 order_code/email
 * 已經確定了，畫面上再放一個表單只是多餘、看起來像沒設計過（使用者原話：
 * 「會員頁面要分開不要顯示上面的框框」）。純粹用「是否已登入」判斷，不是
 * 用是否從訂單記錄點進來判斷——已登入會員本來就該直接去訂單記錄查，不需要
 * 再手動查一次，這個判斷比另外做一個「來源」參數更直接、少一個可以繞過的
 * 旗標。訪客（沒登入）完全不受影響，維持原本的表單。
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Order_Status_Shortcode {

	public function __construct() {
		add_shortcode( 'medusa_order_status', array( $this, 'render' ) );
	}

	public function render(): string {
		wp_enqueue_style( 'neverland-medusa-widget' );

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- 純讀取查詢，持有訂單編號+email 本身就是憑證，見上面 docblock。
		$order_code = isset( $_GET['nvmd_order_code'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_order_code'] ) ) : '';
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$email = isset( $_GET['nvmd_order_email'] ) ? sanitize_email( wp_unslash( $_GET['nvmd_order_email'] ) ) : '';

		$submitted     = ( '' !== $order_code && '' !== $email );
		$order         = null;
		$error         = '';
		$is_logged_in  = '' !== ( new Neverland_Medusa_Member_Session() )->get_token();

		if ( $submitted ) {
			$client = new Neverland_Medusa_Client();
			$result = $client->lookup_order_status( $order_code, $email );

			if ( ! empty( $result['error'] ) ) {
				$error = __( '查詢時發生問題，請稍後再試一次。', 'neverland-medusa' );
			} else {
				$order = $result['order'] ?? null;
			}
		}

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/order-status.php';
		return (string) ob_get_clean();
	}
}
