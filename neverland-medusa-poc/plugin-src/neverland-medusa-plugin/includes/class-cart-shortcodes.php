<?php
/**
 * [medusa_cart] and [medusa_checkout] shortcodes.
 *
 * Phase 2. Both shortcodes read the visitor's current cart via
 * Neverland_Cart_Controller (which creates one if none exists yet) and
 * hand the data off to a plain PHP template. No JS/AJAX: the templates
 * themselves contain the <form> elements that POST to admin-post.php.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Cart_Shortcodes {

	/** @var Neverland_Medusa_Client */
	protected $client;

	/** @var Neverland_Cart_Controller */
	protected $cart_controller;

	public function __construct( Neverland_Cart_Controller $cart_controller ) {
		$this->client          = new Neverland_Medusa_Client();
		$this->cart_controller = $cart_controller;

		add_shortcode( 'medusa_cart', array( $this, 'render_cart' ) );
		add_shortcode( 'medusa_checkout', array( $this, 'render_checkout' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_assets' ) );
	}

	public function enqueue_assets() {
		wp_register_style(
			'neverland-medusa-widget',
			NEVERLAND_MEDUSA_URL . 'assets/css/widget.css',
			array(),
			NEVERLAND_MEDUSA_VERSION
		);
	}

	/**
	 * [medusa_cart checkout_url="..."]
	 *
	 * Displays the visitor's current cart (line items + total) and a link
	 * to the checkout page.
	 *
	 * `checkout_url`: URL of the page where [medusa_checkout] is placed.
	 * Falls back to home_url('/checkout/') if not provided — whoever wires
	 * up the actual pages should either pass this attribute or make sure a
	 * page exists at that default path.
	 *
	 * @param array $atts
	 * @return string
	 */
	public function render_cart( $atts ) {
		$atts = shortcode_atts(
			array(
				'checkout_url' => home_url( '/checkout/' ),
			),
			$atts,
			'medusa_cart'
		);

		wp_enqueue_style( 'neverland-medusa-widget' );

		$cart         = $this->cart_controller->get_or_create_cart();
		$checkout_url = $atts['checkout_url'];

		$notice     = isset( $_GET['nvmd_notice'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_notice'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$notice_msg = isset( $_GET['nvmd_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended

		$shipping_options    = array();
		$cross_sell_products = array();

		if ( empty( $cart['error'] ) && ! empty( $cart['items'] ) ) {
			$shipping_result  = $this->client->get_shipping_options( $cart['id'] );
			$shipping_options = ! empty( $shipping_result['shipping_options'] ) ? $shipping_result['shipping_options'] : array();

			$cross_sell_products = $this->get_cross_sell_products( $cart['items'] );

			if ( $cross_sell_products ) {
				neverland_medusa_enqueue_oceanwp_styles();
			}
		}

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/cart.php';
		return ob_get_clean();
	}

	/**
	 * WooCommerce 的「您可能對此有興趣」是每個商品手動設定的關聯
	 * （cross-sell IDs），這個關聯從沒被遷移進 Medusa
	 * （scripts/migrate-products.js 沒有處理這塊），Medusa 核心也沒有對應
	 * 概念。這裡用「購物車裡第一件商品所屬的分類，找同分類的其他商品」
	 * 做合理替代——不是精確複製原本手動設定的關聯，只是視覺上類似的
	 * 「你可能也需要」區塊。
	 *
	 * @param array $cart_items
	 * @return array Medusa product 陣列，最多 4 件，排除購物車裡已有的商品。
	 */
	protected function get_cross_sell_products( array $cart_items ) {
		$category_id = null;

		foreach ( $cart_items as $item ) {
			$categories = $item['product']['categories'] ?? array();
			if ( ! empty( $categories[0]['id'] ) ) {
				$category_id = $categories[0]['id'];
				break;
			}
		}

		if ( ! $category_id ) {
			return array();
		}

		$in_cart_product_ids = array();
		foreach ( $cart_items as $item ) {
			if ( ! empty( $item['product_id'] ) ) {
				$in_cart_product_ids[] = $item['product_id'];
			}
		}

		$result   = $this->client->get_products(
			array(
				'category_id' => $category_id,
				'limit'       => 8,
			)
		);
		$products = ! empty( $result['products'] ) ? $result['products'] : array();

		$filtered = array_values(
			array_filter(
				$products,
				function ( $product ) use ( $in_cart_product_ids ) {
					return ! in_array( $product['id'] ?? '', $in_cart_product_ids, true );
				}
			)
		);

		return array_slice( $filtered, 0, 4 );
	}

	/**
	 * [medusa_checkout]
	 *
	 * Three states:
	 * - `$_POST['MerchantTradeNo']` present: ECPay's browser-facing
	 *   OrderResultURL just POSTed the visitor's browser here after
	 *   payment (see render_ecpay_order_result() below). Looks the order
	 *   up by MerchantTradeNo and renders the confirmation template.
	 * - `?nvmd_order=<id>` present in the URL: renders the order
	 *   confirmation template for that order directly by Medusa order id.
	 *   Kept for any other flow that already knows the order id outright
	 *   (e.g. a manual/support link); ECPay's own redirect never has one.
	 * - Otherwise: shows the checkout form for the visitor's current cart,
	 *   with the cart's available shipping options. If the cart is empty,
	 *   shows a message instead of the form — there is nothing to check
	 *   out.
	 *
	 * @param array $atts
	 * @return string
	 */
	public function render_checkout( $atts ) {
		wp_enqueue_style( 'neverland-medusa-widget' );

		$member_customer = null;
		$member_session  = new Neverland_Medusa_Member_Session();
		$member_token    = $member_session->get_token();
		if ( '' !== $member_token ) {
			$member_result = $this->client->get_current_customer( $member_token );
			if ( ! empty( $member_result['customer'] ) ) {
				$member_customer = $member_result['customer'];
			}
		}

		if ( ! empty( $_POST['MerchantTradeNo'] ) ) {
			return $this->render_ecpay_order_result();
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only display lookup, not a state change.
		if ( ! empty( $_GET['nvmd_order'] ) ) {
			$order_id = sanitize_text_field( wp_unslash( $_GET['nvmd_order'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended

			$result                 = $this->client->get_order( $order_id );
			$order                  = ! empty( $result['order'] ) ? $result['order'] : null;
			$order_pending_message  = null;
			$order_error_message    = $order ? null : ( $result['message'] ?? __( 'unknown error', 'neverland-medusa' ) );

			ob_start();
			include NEVERLAND_MEDUSA_PATH . 'templates/order-confirmation.php';
			return ob_get_clean();
		}

		$cart = $this->cart_controller->get_or_create_cart();

		// 2026-09-11：已登入會員進到結帳頁時，自動把錢包裡「可使用」的
		// 優惠券套用到購物車，不用他手動再輸入一次代碼——見
		// auto_apply_wallet_coupons() 的完整說明。套用後重新抓一次購物車，
		// 讓折扣即時反映在這次要渲染的畫面上。
		if ( $member_customer && '' !== $member_token && empty( $cart['error'] ) && ! empty( $cart['items'] ) ) {
			$applied_any = $this->auto_apply_wallet_coupons( $member_token, $cart );
			if ( $applied_any ) {
				$cart = $this->cart_controller->get_or_create_cart();
			}
		}

		$notice     = isset( $_GET['nvmd_notice'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_notice'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$notice_msg = isset( $_GET['nvmd_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended

		$shipping_options    = array();
		$cvs_map_urls        = array();
		$ecpay_cvs_selection = $cart['metadata']['ecpay_cvs'] ?? null;

		if ( empty( $cart['error'] ) && ! empty( $cart['items'] ) ) {
			$shipping_result  = $this->client->get_shipping_options( $cart['id'] );
			$shipping_options = ! empty( $shipping_result['shipping_options'] ) ? $shipping_result['shipping_options'] : array();

			// 每個超商取貨選項各自對應一個綠界電子地圖連結（依 LogisticsSubType
			// 分流,7-11 跟全家不是同一個連結)。一般宅配選項沒有這個 metadata,
			// 迴圈裡自然不會產生對應的連結。
			foreach ( $shipping_options as $option ) {
				$sub_type = $option['metadata']['ecpay_logistics_sub_type'] ?? null;
				if ( $sub_type && ! isset( $cvs_map_urls[ $sub_type ] ) ) {
					$cvs_map_urls[ $sub_type ] = $this->client->get_cvs_map_url( $cart['id'], $sub_type );
				}
			}
		}

		/**
		 * 2026-09-21：讀出（並刪除)這張購物車上一次結帳失敗時存下的表單
		 * 內容,讓 checkout-form.php 拿去預填——見
		 * class-cart-controller.php::save_checkout_input_snapshot() 開頭
		 * 的完整說明。沒有存過就是 null，模板據此決定要不要覆蓋原本的
		 * 預設值（會員存的地址等)。
		 */
		$checkout_input_snapshot = ! empty( $cart['id'] )
			? Neverland_Cart_Controller::consume_checkout_input_snapshot( $cart['id'] )
			: null;

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/checkout-form.php';
		return ob_get_clean();
	}

	/**
	 * Handles ECPay's OrderResultURL landing: ECPay's server POSTs the
	 * customer's browser here (form-urlencoded, fields like MerchantTradeNo,
	 * RtnCode, TradeAmt) right after they finish paying at ECPay.
	 *
	 * This is a *separate* thing from ReturnURL (the server-to-server
	 * callback the Medusa backend already handles at /ecpay/callback,
	 * which is the sole authority for actually creating the order).
	 * OrderResultURL is purely a UX redirect — at this point we only have
	 * MerchantTradeNo, not the Medusa order id or payment session id, so we
	 * ask the backend to resolve it for us.
	 *
	 * No nonce here on purpose: ECPay has no way to know our WordPress
	 * nonce, and doesn't need to — this is a normal external-system
	 * callback, not an in-site form submission. Security instead comes from
	 * MerchantTradeNo itself only ever reaching someone who actually paid
	 * (it appears only in ECPay's own POST body / server callback), the
	 * same "possession is authorization" model documented on
	 * get-order-by-merchant-trade-no.ts on the Medusa side, and analogous
	 * to how WooCommerce's own order-received page authorizes guests with
	 * an order id + key rather than a nonce.
	 *
	 * @return string
	 */
	/**
	 * 已登入會員進到結帳頁時，自動套用他錢包裡「可使用」的優惠券——不用
	 * 他再輸入一次代碼（那個表單還是保留給訪客/沒有錢包優惠券的情境用）。
	 *
	 * 直接沿用**既有**、已經在購物車頁/結帳頁驗證過的
	 * `add_promotion_code()` 套用機制，不重做套用邏輯，只是自動幫會員按。
	 * 個別券套用失敗（例如剛好在這次頁面載入之間失效）直接忽略回傳的
	 * 錯誤，不中斷結帳頁渲染——那正是「已失效」分頁該呈現的情況，不該讓
	 * 結帳頁跳錯誤。
	 *
	 * @return bool 是否真的套用了至少一張新的優惠券（呼叫端用來決定要不要
	 *              重新抓一次購物車，讓折扣反映在畫面上）。
	 */
	protected function auto_apply_wallet_coupons( string $member_token, array $cart ): bool {
		$wallet = $this->client->list_coupon_wallet( $member_token );

		if ( empty( $wallet['wallet']['available'] ) ) {
			return false;
		}

		$already_applied = array();
		foreach ( $cart['promotions'] ?? array() as $promotion ) {
			if ( ! empty( $promotion['code'] ) ) {
				$already_applied[] = $promotion['code'];
			}
		}

		$applied_any = false;
		foreach ( $wallet['wallet']['available'] as $entry ) {
			if ( empty( $entry['code'] ) || in_array( $entry['code'], $already_applied, true ) ) {
				continue;
			}
			$result = $this->client->add_promotion_code( $cart['id'], $entry['code'] );
			if ( empty( $result['error'] ) ) {
				$applied_any = true;
			}
		}

		return $applied_any;
	}

	protected function render_ecpay_order_result() {
		$merchant_trade_no = sanitize_text_field( wp_unslash( $_POST['MerchantTradeNo'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Missing -- external ECPay callback, see docblock above.

		$result = $this->client->get_order_by_merchant_trade_no( $merchant_trade_no );

		$order                 = null;
		$order_pending_message = null;
		$order_failed_message  = null;
		$order_error_message   = null;

		if ( ! empty( $result['error'] ) ) {
			$order_error_message = $result['message'] ?? __( 'unknown error', 'neverland-medusa' );
		} elseif ( 'found' === ( $result['status'] ?? '' ) && ! empty( $result['order'] ) ) {
			$order = $result['order'];

			// 讓 neverland-cart-tracker（如果有裝）知道這個訪客真的下單了，
			// 停止對他提供「恢復購物車」——見 functions-cart-tracker-bridge.php
			// 開頭的說明：這個外掛認的 WooCommerce 結帳完成 hook 在 Medusa+
			// 綠界的流程裡永遠不會觸發，只能在這裡（訂單確認頁,已經跟
			// Medusa 核對過真的有這筆訂單)主動通知。
			neverland_medusa_report_cart_converted_to_tracker( $order['email'] ?? '' );
		} elseif ( 'failed' === ( $result['status'] ?? '' ) ) {
			// 2026-08-18 補上：綠界已經明確判定付款失敗（見 Medusa 端
			// get-order-by-merchant-trade-no.ts 的說明)，訂單本來就不會
			// 被建立。以前這裡跟 pending 走同一條路徑，客人重新整理到
			// 天荒地老也不會有結果，畫面卻一直顯示「處理中」——現在明確
			// 顯示失敗訊息，購物車 cookie 本來就有保留（handle_checkout()
			// 刻意不清),讓客人可以直接重新結帳,不用重新加一次商品。
			$order_failed_message = ! empty( $result['reason'] )
				? $result['reason']
				: __( '付款失敗，請重新嘗試結帳或改用其他付款方式。', 'neverland-medusa' );
		} elseif ( 'pending' === ( $result['status'] ?? '' ) ) {
			// 真實的競態條件，不是錯誤：綠界的 ReturnURL（伺服器對伺服器，
			// 負責建立訂單）跟 OrderResultURL（把瀏覽器導回來）是分開送的
			// 兩個請求，客人的瀏覽器完全可能比 ReturnURL 的處理更早落地。
			$order_pending_message = ! empty( $result['reason'] )
				? $result['reason']
				: __( '訂單處理中，請稍候重新整理此頁面。', 'neverland-medusa' );
		} else {
			// 不是預期中的任何形狀（後端版本不相容之類），當成錯誤處理，
			// 但用一個對客人友善、不會嚇到人的訊息。
			$order_error_message = __( '目前無法確認訂單狀態，請稍候重新整理此頁面，或聯繫客服協助查詢。', 'neverland-medusa' );
		}

		$retry_checkout_url = home_url( '/checkout/' );

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/order-confirmation.php';
		return ob_get_clean();
	}
}
