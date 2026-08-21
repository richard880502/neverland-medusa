<?php
/**
 * 跟 neverland-cart-tracker（「Neverland 購物車分析」棄單追蹤外掛)之間的
 * 相容層。
 *
 * 那個外掛判斷「現在的購物車內容」跟「有沒有下單」都只認 WooCommerce 自己
 * 的東西：WC()->cart 的內容、以及 woocommerce_checkout_order_processed／
 * woocommerce_store_api_checkout_order_processed 這兩個結帳完成 hook。
 * Medusa 橋接後兩個假設都不成立——storefront 的加入購物車／結帳完全改走
 * 這個外掛直接打 Medusa API（見 class-cart-controller.php），不會經過
 * WC()->cart；訂單則是綠界回呼 Medusa 自己的伺服器非同步完成，不會觸發
 * WC 的結帳 hook。實測過：客人真的付款完成後,那個外掛完全不知道,保留期限
 * 內會一直跳出「要不要恢復購物車」,而且彈窗內容還是 WC()->cart 那份（永遠
 * 是空的、或很久以前留下的舊資料),不是客人真正在 Medusa 那邊的購物車。
 *
 * 這裡的函式是給 neverland-cart-tracker 呼叫或被它呼叫的公開整合點——
 * 刻意設計成單向：這個外掛認 neverland-cart-tracker 的公開函式（用
 * function_exists() 判斷有沒有裝),neverland-cart-tracker 不需要認識我們
 * 任何內部 class。這樣兩邊各自能獨立停用，不會互相炸掉。
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! function_exists( 'neverland_medusa_cart_snapshot_for_tracker' ) ) {
	/**
	 * 把 Medusa 的 cart 結構轉成 neverland-cart-tracker 認得的簡化格式
	 * （對照它原本從 WC()->cart 組出來的 nlat_cart_snapshot() 形狀)。
	 * 獨立成一個函式是因為下面兩個呼叫點都要用同一份轉換邏輯，不要讓兩處
	 * 各自組一份、之後改一個忘了改另一個。
	 *
	 * @param array $cart Neverland_Medusa_Client::get_cart() 的 $result['cart']。
	 * @return array
	 */
	function neverland_medusa_cart_snapshot_for_tracker( array $cart ) {
		$items = array();

		foreach ( $cart['items'] ?? array() as $item ) {
			$items[] = array(
				'name'       => (string) ( $item['product_title'] ?? $item['title'] ?? '' ),
				'quantity'   => (int) ( $item['quantity'] ?? 0 ),
				'line_total' => (float) ( $item['total'] ?? 0 ),
			);
		}

		return array(
			'items'      => $items,
			'item_count' => (int) array_sum( array_column( $items, 'quantity' ) ),
			'total'      => (float) ( $cart['total'] ?? 0 ),
			'currency'   => strtoupper( (string) ( $cart['currency_code'] ?? '' ) ),
			'email'      => (string) ( $cart['email'] ?? '' ),
			'completed'  => ! empty( $cart['completed_at'] ),
		);
	}
}

if ( ! function_exists( 'neverland_medusa_get_current_cart_state' ) ) {
	/**
	 * 讀取「這個請求」的 nvmd_cart_id cookie 所指的 Medusa 購物車最新狀態。
	 *
	 * 純讀取、沒有副作用——跟 Neverland_Cart_Controller::get_or_create_cart()
	 * 不一樣，這裡沒有 cookie 時不會建立新購物車。給其他外掛（目前只有
	 * neverland-cart-tracker）即時查詢「訪客現在手上的購物車是不是空的／
	 * 已經結帳完成」用，不是給我們自己內部流程用的。
	 *
	 * @return array|null null 表示沒有 cart cookie，或購物車已經抓不到。
	 */
	function neverland_medusa_get_current_cart_state() {
		if ( empty( $_COOKIE['nvmd_cart_id'] ) ) {
			return null;
		}

		$cart_id = sanitize_text_field( wp_unslash( $_COOKIE['nvmd_cart_id'] ) );
		$client  = new Neverland_Medusa_Client();
		$result  = $client->get_cart( $cart_id );

		if ( empty( $result['cart'] ) ) {
			return null;
		}

		return neverland_medusa_cart_snapshot_for_tracker( $result['cart'] );
	}
}

if ( ! function_exists( 'neverland_medusa_report_cart_to_tracker' ) ) {
	/**
	 * 購物車有異動（加入／移除／改數量／套用或移除折價券)時呼叫，讓
	 * neverland-cart-tracker（如果有裝）知道最新內容。找不到那個外掛的
	 * 公開函式時完全不做事——它是可選的，不是相依套件。
	 *
	 * @param array $cart Neverland_Medusa_Client 呼叫成功後回傳的 $result['cart']。
	 */
	function neverland_medusa_report_cart_to_tracker( array $cart ) {
		if ( ! function_exists( 'nlat_report_cart_snapshot' ) ) {
			return;
		}

		nlat_report_cart_snapshot( neverland_medusa_cart_snapshot_for_tracker( $cart ) );
	}
}

if ( ! function_exists( 'neverland_medusa_report_cart_converted_to_tracker' ) ) {
	/**
	 * 訂單真的成立時呼叫（render_ecpay_order_result() 確認 Medusa 端已經
	 * 有這筆訂單之後),讓 neverland-cart-tracker 停止對這個訪客提供
	 * 「恢復購物車」——取代它原本只認得的 WooCommerce 結帳完成 hook。
	 *
	 * @param string $email 訂單的收件信箱，cart-tracker 找不到 cart_key
	 *                       cookie 時會退而用信箱雜湊比對。
	 */
	function neverland_medusa_report_cart_converted_to_tracker( $email ) {
		if ( ! function_exists( 'nlat_report_cart_converted' ) ) {
			return;
		}

		nlat_report_cart_converted( (string) $email );
	}
}
