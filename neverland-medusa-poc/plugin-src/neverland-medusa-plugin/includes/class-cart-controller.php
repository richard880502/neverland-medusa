<?php
/**
 * Cart controller: cookie-based cart state + admin-post form handlers.
 *
 * Phase 2. There is no JS/AJAX here on purpose (see plan docs): "add to
 * cart" and "checkout" are plain HTML <form> POSTs to WordPress's
 * admin-post.php, handled server-side, and finished with a redirect. The
 * Medusa cart id is kept in a plain, server-side-only cookie so no
 * front-end state management is needed for this proof-of-concept.
 *
 * ── 結帳流程在接上綠界 ECPay 之後改變了（2026-08-14）──
 *
 * 舊流程（Phase 2，用 Medusa 內建測試付款方式）：
 *   送出結帳表單 → 建立付款 session → 立刻 complete cart → 訂單成立 → 導回成功頁
 *
 * 新流程（真實金流）：
 *   送出結帳表單 → 建立綠界付款 session（拿到帶 CheckMacValue 的表單參數）
 *   → 輸出自動送出的表單把瀏覽器導到綠界付款頁
 *   → 消費者付款
 *   → **綠界的伺服器**回呼 Medusa（/ecpay/callback）→ Medusa 驗簽後自動把
 *     購物車轉成訂單
 *   → 消費者的瀏覽器被導回 OrderResultURL（純粹顯示結果，不決定訂單成立與否）
 *
 * 關鍵差異：訂單成立的時機從「前台呼叫」變成「綠界回呼觸發」。
 * 這是刻意的 —— 若依賴瀏覽器導回才建立訂單，消費者付完款關掉分頁就會
 * 變成收了錢卻沒有訂單。詳見 handle_checkout() 裡的說明。
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Cart_Controller {

	/**
	 * Name of the cookie that stores the visitor's current Medusa cart id.
	 */
	const COOKIE_NAME = 'nvmd_cart_id';

	/**
	 * admin-post.php action names and matching nonce actions/fields.
	 */
	const ADD_TO_CART_ACTION      = 'nvmd_add_to_cart';
	const ADD_TO_CART_NONCE_FIELD = 'nvmd_add_to_cart_nonce';

	/**
	 * 對應真正 WooCommerce 購物車頁的 `<form class="woocommerce-cart-form">`
	 * ——那個表單本身也是「一個表單、多種意圖」：數量批次更新、套用折價券、
	 * 移除單一品項全部在同一個 `<form>` 裡（用不同 name 的送出按鈕分流，
	 * WC 自己用 `update_cart` / `apply_coupon` 兩個按鈕 name，我們多加一個
	 * `nvmd_remove_line_item`），而且全部共用同一個 nonce（真正 WooCommerce
	 * 也是這樣：整份表單只有一個 `woocommerce-cart-nonce` 隱藏欄位，不是
	 * 每個按鈕各自一個）。
	 *
	 * 這是刻意的架構選擇，不是偷懶：数量輸入格跟移除按鈕都要出現在同一張
	 * `<table>` 的同一列裡，如果每個小動作都各自包一個 `<form>`，就會變成
	 * `<form>` 巢狀在 `<form>` 裡——這是無效的 HTML，瀏覽器解析時會直接
	 * 忽略巢狀的內層表單，行為不可預期。用「送出按鈕自帶 name/value」
	 * 是標準、無 JS 也能運作的正確解法（只有真正被點擊的按鈕的
	 * name/value 會出現在送出的表單資料裡，沒被點的按鈕完全不會送出）。
	 *
	 * ⚠️ 折價券按鈕的 name **不能**跟真正 WooCommerce 一樣叫
	 * `apply_coupon`：WooCommerce 外掛還在啟用（橋接期間全站都是），它
	 * 自己的 `WC_Form_Handler::update_cart_action()`（掛在全站的
	 * `wp_loaded`，不分頁面）裡有一段完全不檢查 nonce 的邏輯：
	 *   `if ( ! empty( $_POST['apply_coupon'] ) && ! empty( $_POST['coupon_code'] ) )
	 *        WC()->cart->add_discount( wc_format_coupon_code( $_POST['coupon_code'] ) );`
	 * 只要一個請求同時帶有 `apply_coupon` 跟 `coupon_code` 這兩個 POST
	 * 欄位（不管 nonce 對不對、也不管是不是我們自己的 admin-post.php
	 * 請求），這段就會執行，去查一個 Medusa 的折價券碼在 WooCommerce
	 * 自己的優惠券系統裡存不存在——當然不存在，於是印出「優惠券「xxx」
	 * 不存在！」這種官方錯誤訊息，蓋掉我們自己真正的處理結果。已用真實
	 * staging 環境實測抓到（訊息裡的代碼還被 WC 自動轉小寫，是
	 * `wc_format_coupon_code()` 的行為，不是我們的程式做的）。
	 * `update_cart` 這個 name 沒有這個問題——它下面真正處理數量的邏輯
	 * 有檢查 `wp_verify_nonce( $nonce_value, 'woocommerce-cart' )`，我們的
	 * nonce action 是 `nvmd_cart_form`，驗不過，WC 自己的邏輯不會執行。
	 * 折價券按鈕因此改用 `nvmd_apply_coupon` 這個不會撞名的 name。
	 */
	const CART_FORM_ACTION      = 'nvmd_cart_form';
	const CART_FORM_NONCE_FIELD = 'nvmd_cart_form_nonce';

	const REMOVE_COUPON_ACTION      = 'nvmd_remove_coupon';
	const REMOVE_COUPON_NONCE_FIELD = 'nvmd_remove_coupon_nonce';

	const SELECT_SHIPPING_ACTION      = 'nvmd_select_shipping';
	const SELECT_SHIPPING_NONCE_FIELD = 'nvmd_select_shipping_nonce';

	const CHECKOUT_ACTION      = 'nvmd_checkout';
	const CHECKOUT_NONCE_FIELD = 'nvmd_checkout_nonce';

	/**
	 * Medusa 端註冊的綠界付款供應商 id。
	 *
	 * 格式是 `pp_{模組 id}_{provider identifier}` —— 模組在 medusa-config.ts
	 * 註冊時 id 是 'ecpay'，provider class 的 static identifier 也是 'ecpay'，
	 * 所以組出來是 pp_ecpay_ecpay（不是直覺的 pp_ecpay）。
	 * 用 `GET /admin/payments/payment-providers` 可以確認實際值。
	 */
	const ECPAY_PROVIDER_ID = 'pp_ecpay_ecpay';

	/** @var Neverland_Medusa_Client */
	protected $client;

	public function __construct() {
		$this->client = new Neverland_Medusa_Client();

		add_action( 'admin_post_' . self::ADD_TO_CART_ACTION, array( $this, 'handle_add_to_cart' ) );
		add_action( 'admin_post_nopriv_' . self::ADD_TO_CART_ACTION, array( $this, 'handle_add_to_cart' ) );

		add_action( 'admin_post_' . self::CART_FORM_ACTION, array( $this, 'handle_cart_form' ) );
		add_action( 'admin_post_nopriv_' . self::CART_FORM_ACTION, array( $this, 'handle_cart_form' ) );

		add_action( 'admin_post_' . self::REMOVE_COUPON_ACTION, array( $this, 'handle_remove_coupon' ) );
		add_action( 'admin_post_nopriv_' . self::REMOVE_COUPON_ACTION, array( $this, 'handle_remove_coupon' ) );

		add_action( 'admin_post_' . self::SELECT_SHIPPING_ACTION, array( $this, 'handle_select_shipping' ) );
		add_action( 'admin_post_nopriv_' . self::SELECT_SHIPPING_ACTION, array( $this, 'handle_select_shipping' ) );

		add_action( 'admin_post_' . self::CHECKOUT_ACTION, array( $this, 'handle_checkout' ) );
		add_action( 'admin_post_nopriv_' . self::CHECKOUT_ACTION, array( $this, 'handle_checkout' ) );
	}

	/**
	 * Read the cart id currently stored in the visitor's cookie, if any.
	 *
	 * @return string
	 */
	protected function get_cart_id_from_cookie() {
		if ( empty( $_COOKIE[ self::COOKIE_NAME ] ) ) {
			return '';
		}

		return sanitize_text_field( wp_unslash( $_COOKIE[ self::COOKIE_NAME ] ) );
	}

	/**
	 * Persist a cart id to the visitor's cookie. Plain server-side cookie,
	 * no JS involved. 30 day lifetime is arbitrary for this POC.
	 *
	 * @param string $cart_id
	 */
	protected function set_cart_id_cookie( string $cart_id ) {
		$expire = time() + ( 30 * DAY_IN_SECONDS );
		$path   = defined( 'COOKIEPATH' ) ? COOKIEPATH : '/';
		$domain = defined( 'COOKIE_DOMAIN' ) ? COOKIE_DOMAIN : '';

		setcookie( self::COOKIE_NAME, $cart_id, $expire, $path, $domain, is_ssl(), true );
		$_COOKIE[ self::COOKIE_NAME ] = $cart_id;
	}

	/**
	 * Clear the cart cookie, e.g. once a cart has been completed into an
	 * order and can no longer be reused.
	 */
	protected function clear_cart_id_cookie() {
		$path   = defined( 'COOKIEPATH' ) ? COOKIEPATH : '/';
		$domain = defined( 'COOKIE_DOMAIN' ) ? COOKIE_DOMAIN : '';

		setcookie( self::COOKIE_NAME, '', time() - YEAR_IN_SECONDS, $path, $domain, is_ssl(), true );
		unset( $_COOKIE[ self::COOKIE_NAME ] );
	}

	/**
	 * Get the visitor's current cart, creating a new one (and storing its
	 * id in the cookie) if the cookie is empty, or if the cart id it holds
	 * turns out to be invalid/expired on Medusa's side (e.g. a 404, or an
	 * already-completed cart), or if it belongs to a different region than
	 * the store currently sells in.
	 *
	 * @return array The Medusa cart array (i.e. $result['cart']), or an
	 *               ['error' => true, 'message' => ...] shape if even
	 *               creating a fresh cart failed.
	 */
	public function get_or_create_cart() {
		$cart_id   = $this->get_cart_id_from_cookie();
		$region_id = $this->client->get_default_region_id();

		if ( ! $region_id ) {
			return array(
				'error'   => true,
				'message' => __( 'Could not determine a region to create a cart in.', 'neverland-medusa' ),
			);
		}

		if ( '' !== $cart_id ) {
			$result = $this->client->get_cart( $cart_id );

			if ( empty( $result['error'] ) && ! empty( $result['cart'] ) ) {
				$cart_region = $result['cart']['region_id'] ?? '';

				// ⚠️ Medusa 的 `GET /store/carts/{id}` 對「已經結帳完成」的
				// 購物車不會回錯誤——它會照常回傳 200 跟這張購物車最後的
				// 內容快照，只是多了一個非空的 completed_at。這個坑是實測
				// 抓到的：訪客帶著舊 cookie（例如剛付款完成、綠界回呼已經
				// 把這張購物車轉成訂單）回到購物車頁時，這裡如果只看
				// 「有沒有 error」會誤判成「還能用」，於是把這張已經定案、
				// 唯讀的購物車內容原樣顯示出來；接下來任何寫入操作（選
				// 貨運方式、改數量、結帳……)在 Medusa 那邊都會被擋下來，
				// 回一個「Cart xxx is already completed」的 400，而這個
				// 錯誤訊息會直接被 redirect_with_error() 原樣丟給消費者看
				// ——完全看不出來是「你的購物車已經結帳過了」這件事。
				//
				// 所以完成與否要走跟 region 不符一樣的處理方式：不是「有沒有
				// error」，是「這張購物車還能不能繼續用」，只要已完成就當
				// 舊購物車失效，直接建立新的。
				$is_completed = ! empty( $result['cart']['completed_at'] );

				if ( ! $is_completed && ( '' === $cart_region || $cart_region === $region_id ) ) {
					return $this->maybe_attach_member( $result['cart'] );
				}
			}

			// 走到這裡代表舊購物車不能用了（失效、已結帳完成，或 region 不符），
			// 直接建立新的，不要把錯誤丟給消費者看。
		}

		$created = $this->client->create_cart( $region_id );

		if ( ! empty( $created['error'] ) ) {
			return $created;
		}

		if ( empty( $created['cart']['id'] ) ) {
			return array(
				'error'   => true,
				'message' => __( 'Server did not return a cart id when creating a new cart.', 'neverland-medusa' ),
			);
		}

		$this->set_cart_id_cookie( $created['cart']['id'] );

		return $this->maybe_attach_member( $created['cart'] );
	}

	/**
	 * Registered customers own their cart; guests continue without a token.
	 * An expired token (401) is cleared and degrades to guest mode. A 404
	 * means the token itself is still a validly-signed JWT but the customer
	 * record it points at is gone — e.g. the account was deleted from the
	 * admin (實測抓到:2026-09-07 清空 staging 測試顧客之後,還留著舊
	 * session 的瀏覽器再操作購物車,每一次 transfer_cart_to_customer() 都
	 * 收到 `Customer with id: ... was not found` 這個 404,原本只認
	 * 401 的話,這個 404 會被當成「其他失敗」整包當成購物車回傳，導致
	 * get_or_create_cart() 判斷成購物車本身出錯，擋下後續所有購物車操作
	 * ——包含移除品項——不是移除功能本身壞掉）。跟 401 一樣沒有帳號可保護
	 * 了，同樣該清掉這個失效 session、降級成訪客，而不是卡住整個購物車。
	 * 其餘錯誤（例如網路問題）維持原本「往上丟」的行為，避免真的登入中的
	 * 會員訂單被靜默判定成訪客訂單。
	 */
	private function maybe_attach_member( array $cart ): array {
		$session = new Neverland_Medusa_Member_Session();
		$token   = $session->get_token();

		if ( '' === $token || empty( $cart['id'] ) ) {
			return $cart;
		}

		$result = $this->client->transfer_cart_to_customer( $cart['id'], $token );
		if ( ! empty( $result['error'] ) ) {
			$code = ! empty( $result['code'] ) ? (int) $result['code'] : 0;
			if ( 401 === $code || 404 === $code ) {
				$session->destroy();
				return $cart;
			}
			return $result;
		}

		return ! empty( $result['cart'] ) ? $result['cart'] : $cart;
	}

	/**
	 * Handles the "Add to cart" form submission from templates/product-grid.php.
	 * Public-facing, so both the logged-in (admin_post_*) and guest
	 * (admin_post_nopriv_*) hooks are registered in the constructor.
	 */
	public function handle_add_to_cart() {
		if (
			! isset( $_POST[ self::ADD_TO_CART_NONCE_FIELD ] ) ||
			! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST[ self::ADD_TO_CART_NONCE_FIELD ] ) ), self::ADD_TO_CART_ACTION )
		) {
			wp_die( esc_html__( 'Security check failed. Please go back and try again.', 'neverland-medusa' ) );
		}

		$redirect_to = wp_get_referer() ? wp_get_referer() : home_url( '/' );

		$variant_id = isset( $_POST['variant_id'] ) ? sanitize_text_field( wp_unslash( $_POST['variant_id'] ) ) : '';
		$quantity   = isset( $_POST['quantity'] ) ? absint( $_POST['quantity'] ) : 1;

		if ( $quantity < 1 ) {
			$quantity = 1;
		}

		if ( '' === $variant_id ) {
			$this->redirect_with_error( $redirect_to, __( 'Missing product variant.', 'neverland-medusa' ) );
		}

		$cart = $this->get_or_create_cart();

		if ( ! empty( $cart['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $cart['message'] );
		}

		$result = $this->client->add_line_item( $cart['id'], $variant_id, $quantity );

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $result['message'] );
		}

		if ( ! empty( $result['cart'] ) ) {
			neverland_medusa_report_cart_to_tracker( $result['cart'] );
		}

		if ( ! empty( $_POST['nvmd_buy_now'] ) ) {
			$settings    = get_option( 'neverland_medusa_settings', array() );
			$redirect_to = ! empty( $settings['checkout_url'] ) ? $settings['checkout_url'] : home_url( '/checkout-2/' );
		}

		wp_safe_redirect( add_query_arg( 'nvmd_notice', 'added', $redirect_to ) );
		exit;
	}

	/**
	 * 對應真正 WooCommerce 那個大表單：數量批次更新、套用折價券、移除單一
	 * 品項,三種意圖共用同一個 `<form>`、同一個 nonce,靠送出按鈕各自的
	 * name 分流（見上面 CART_FORM_ACTION 常數的註解，解釋為什麼不拆成三個
	 * 各自獨立的 `<form>`——那樣會造成表單巢狀,是無效的 HTML）。
	 *
	 * 判斷順序：先看是不是按了移除按鈕，再看是不是按了套用折價券，最後
	 * 才當作數量批次更新——因為移除／套用折價券都是「明確按了某顆按鈕」
	 * 才會出現對應欄位，數量更新沒有專屬按鈕欄位（`update_cart` 這個
	 * name 只是視覺上的按鈕，沒有特別要檢查它,只要不是前兩者就當數量
	 * 更新處理，這樣就算按鈕本身的 name 沒送到也不影響)。
	 */
	public function handle_cart_form() {
		if (
			! isset( $_POST[ self::CART_FORM_NONCE_FIELD ] ) ||
			! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST[ self::CART_FORM_NONCE_FIELD ] ) ), self::CART_FORM_ACTION )
		) {
			wp_die( esc_html__( 'Security check failed. Please go back and try again.', 'neverland-medusa' ) );
		}

		$redirect_to = wp_get_referer() ? wp_get_referer() : home_url( '/' );

		if ( ! empty( $_POST['nvmd_remove_line_item'] ) ) {
			$this->process_remove_line_item_from_cart_form( $redirect_to );
			return;
		}

		if ( isset( $_POST['nvmd_apply_coupon'] ) ) {
			$this->process_apply_coupon( $redirect_to );
			return;
		}

		$this->process_update_quantities( $redirect_to );
	}

	/**
	 * 每一列的移除按鈕：`<button name="nvmd_remove_line_item" value="{id}">`
	 * ——按鈕本身的值就是要移除的 line item id,不用額外的 hidden 欄位
	 * （不然多列會有多個同名 hidden 欄位互相打架）。
	 */
	protected function process_remove_line_item_from_cart_form( string $redirect_to ) {
		$line_item_id = sanitize_text_field( wp_unslash( $_POST['nvmd_remove_line_item'] ) );

		$cart = $this->get_or_create_cart();

		if ( ! empty( $cart['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $cart['message'] );
		}

		$result = $this->client->remove_line_item( $cart['id'], $line_item_id );

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $result['message'] );
		}

		// ⚠️ 這個端點成功時的更新後購物車在 ['parent']，不是 ['cart']
		// ——見 class-medusa-client.php 的 remove_line_item() docblock。
		if ( ! empty( $result['parent'] ) ) {
			neverland_medusa_report_cart_to_tracker( $result['parent'] );
		}

		wp_safe_redirect( add_query_arg( 'nvmd_notice', 'removed', $redirect_to ) );
		exit;
	}

	/**
	 * 套用折價券／促銷碼。Medusa 對無效代碼回 400 + 一段可讀訊息（不是
	 * 404），已用真實 staging 環境驗證過，這裡直接把訊息原樣帶給訪客看，
	 * 不用自己編錯誤文案。
	 */
	protected function process_apply_coupon( string $redirect_to ) {
		$code = isset( $_POST['coupon_code'] ) ? sanitize_text_field( wp_unslash( $_POST['coupon_code'] ) ) : '';

		if ( '' === $code ) {
			$this->redirect_with_error( $redirect_to, __( '請輸入折價券代碼。', 'neverland-medusa' ) );
		}

		$cart = $this->get_or_create_cart();

		if ( ! empty( $cart['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $cart['message'] );
		}

		$result = $this->client->add_promotion_code( $cart['id'], $code );

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $result['message'] );
		}

		if ( ! empty( $result['cart'] ) ) {
			neverland_medusa_report_cart_to_tracker( $result['cart'] );
		}

		wp_safe_redirect( add_query_arg( 'nvmd_notice', 'coupon_applied', $redirect_to ) );
		exit;
	}

	/**
	 * WooCommerce 購物車頁「更新購物車」按鈕的對應行為：一次送出整張表格
	 * 目前每一列的數量，只對真的變動過的品項打 API。刻意沿用 WooCommerce
	 * 自己的欄位命名慣例（`cart[{line_item_id}][qty]`），方便對照原本的
	 * markup，不是巧合。
	 *
	 * 數量填 0 視同移除，呼叫 remove_line_item() 而不是帶著 quantity=0
	 * 打更新 API——沒有實測過 Medusa 對 0 的行為，不要假設。
	 */
	protected function process_update_quantities( string $redirect_to ) {
		$rows = isset( $_POST['cart'] ) && is_array( $_POST['cart'] ) ? wp_unslash( $_POST['cart'] ) : array(); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.MissingUnslash

		if ( ! $rows ) {
			wp_safe_redirect( $redirect_to );
			exit;
		}

		$cart = $this->get_or_create_cart();

		if ( ! empty( $cart['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $cart['message'] );
		}

		$current_quantities = array();
		foreach ( $cart['items'] ?? array() as $item ) {
			if ( ! empty( $item['id'] ) ) {
				$current_quantities[ $item['id'] ] = (int) ( $item['quantity'] ?? 0 );
			}
		}

		$latest_cart = null;

		foreach ( $rows as $line_item_id => $row ) {
			$line_item_id = sanitize_text_field( (string) $line_item_id );
			$quantity     = isset( $row['qty'] ) ? absint( $row['qty'] ) : null;

			if ( null === $quantity || ! array_key_exists( $line_item_id, $current_quantities ) ) {
				continue; // Unknown line item or missing qty field — skip rather than guess.
			}

			if ( $quantity === $current_quantities[ $line_item_id ] ) {
				continue; // Not actually changed — don't call the API for nothing.
			}

			$result = ( 0 === $quantity )
				? $this->client->remove_line_item( $cart['id'], $line_item_id )
				: $this->client->update_line_item_quantity( $cart['id'], $line_item_id, $quantity );

			if ( ! empty( $result['error'] ) ) {
				$this->redirect_with_error( $redirect_to, $result['message'] );
			}

			// remove_line_item()（DELETE）回的更新後購物車在 ['parent']，
			// update_line_item_quantity()（POST）在 ['cart']——兩種都可能
			// 出現在這個迴圈裡，取有值的那一個。
			$latest_cart = $result['cart'] ?? $result['parent'] ?? $latest_cart;
		}

		if ( $latest_cart ) {
			neverland_medusa_report_cart_to_tracker( $latest_cart );
		}

		wp_safe_redirect( add_query_arg( 'nvmd_notice', 'updated', $redirect_to ) );
		exit;
	}

	/**
	 * 移除一組已套用的折價券。
	 */
	public function handle_remove_coupon() {
		if (
			! isset( $_POST[ self::REMOVE_COUPON_NONCE_FIELD ] ) ||
			! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST[ self::REMOVE_COUPON_NONCE_FIELD ] ) ), self::REMOVE_COUPON_ACTION )
		) {
			wp_die( esc_html__( 'Security check failed. Please go back and try again.', 'neverland-medusa' ) );
		}

		$redirect_to = wp_get_referer() ? wp_get_referer() : home_url( '/' );
		$code        = isset( $_POST['code'] ) ? sanitize_text_field( wp_unslash( $_POST['code'] ) ) : '';

		if ( '' === $code ) {
			$this->redirect_with_error( $redirect_to, __( 'Missing coupon code.', 'neverland-medusa' ) );
		}

		$cart = $this->get_or_create_cart();

		if ( ! empty( $cart['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $cart['message'] );
		}

		$result = $this->client->remove_promotion_code( $cart['id'], $code );

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $result['message'] );
		}

		if ( ! empty( $result['cart'] ) ) {
			neverland_medusa_report_cart_to_tracker( $result['cart'] );
		}

		wp_safe_redirect( add_query_arg( 'nvmd_notice', 'coupon_removed', $redirect_to ) );
		exit;
	}

	/**
	 * 購物車頁選擇貨運方式。跟結帳頁的 handle_checkout() 各自獨立呼叫
	 * add_shipping_method()——已用真實 staging 環境驗證過，同一顆購物車
	 * 重複呼叫（含換不同方式）不會疊加運費，所以兩邊各自呼叫是安全的，
	 * 不用共用狀態或互相協調。
	 */
	public function handle_select_shipping() {
		if (
			! isset( $_POST[ self::SELECT_SHIPPING_NONCE_FIELD ] ) ||
			! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST[ self::SELECT_SHIPPING_NONCE_FIELD ] ) ), self::SELECT_SHIPPING_ACTION )
		) {
			wp_die( esc_html__( 'Security check failed. Please go back and try again.', 'neverland-medusa' ) );
		}

		$redirect_to        = wp_get_referer() ? wp_get_referer() : home_url( '/' );
		$shipping_option_id = isset( $_POST['shipping_option_id'] ) ? sanitize_text_field( wp_unslash( $_POST['shipping_option_id'] ) ) : '';

		if ( '' === $shipping_option_id ) {
			$this->redirect_with_error( $redirect_to, __( '請選擇一種運送方式。', 'neverland-medusa' ) );
		}

		$cart = $this->get_or_create_cart();

		if ( ! empty( $cart['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $cart['message'] );
		}

		$result = $this->client->add_shipping_method( $cart['id'], $shipping_option_id );

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $result['message'] );
		}

		wp_safe_redirect( add_query_arg( 'nvmd_notice', 'shipping_updated', $redirect_to ) );
		exit;
	}

	/**
	 * 依 Neverland_Checkout_Fields 的定義收一個區塊的 POST 值。
	 *
	 * 回傳三份資料：
	 * - values：欄位 key => 已消毒的值
	 * - missing：必填但沒填的欄位「顯示名稱」，用來組錯誤訊息
	 * - metadata：medusa 為 null 的欄位，要存進 cart.metadata 的部分
	 *
	 * @param string $section billing | shipping | additional
	 * @return array{values: array, missing: array, metadata: array}
	 */
	protected function collect_section_input( $section ) {
		$values   = array();
		$missing  = array();
		$metadata = array();

		foreach ( Neverland_Checkout_Fields::get( $section ) as $key => $field ) {
			$raw = isset( $_POST[ $key ] ) ? wp_unslash( $_POST[ $key ] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Missing -- nonce 已在 handle_checkout() 開頭驗過。

			switch ( $field['type'] ?? 'text' ) {
				case 'email':
					$value = sanitize_email( $raw );
					break;
				case 'textarea':
					$value = sanitize_textarea_field( $raw );
					break;
				default:
					$value = sanitize_text_field( $raw );
			}

			if ( '' === $value && ! empty( $field['default'] ) ) {
				$value = $field['default'];
			}

			if ( '' === $value && ! empty( $field['required'] ) ) {
				$missing[] = $field['label'] ?? $key;
			}

			$values[ $key ] = $value;

			// medusa 為 null 表示 Medusa 沒有原生欄位，得走 metadata。
			if ( '' !== $value && array_key_exists( 'medusa', $field ) && null === $field['medusa'] ) {
				$metadata[ $field['metadata_key'] ?? $key ] = $value;
			}
		}

		return array(
			'values'   => $values,
			'missing'  => $missing,
			'metadata' => $metadata,
		);
	}

	/**
	 * 把一個區塊的欄位值轉成 Medusa 的 address 結構。
	 *
	 * 台灣的姓名是單一欄位（正式站把 last_name 停用），但 Medusa 的
	 * address 有 first_name / last_name 兩欄。這裡沿用原本的處理方式：
	 * 以空白切一刀，沒有空白時 last_name 留空。
	 *
	 * @param array  $values  collect_section_input() 的 values
	 * @param string $prefix  billing | shipping
	 * @return array
	 */
	protected function to_medusa_address( array $values, $prefix ) {
		$address = array();

		foreach ( Neverland_Checkout_Fields::get( $prefix ) as $key => $field ) {
			$target = $field['medusa'] ?? null;

			// null → 走 metadata；cart_email → 不屬於 address。
			if ( null === $target || 'cart_email' === $target ) {
				continue;
			}

			$value = $values[ $key ] ?? '';

			if ( '' === $value ) {
				continue;
			}

			if ( 'country_code' === $target ) {
				// Medusa 要小寫兩碼 ISO。
				$value = strtolower( substr( $value, 0, 2 ) );
			}

			$address[ $target ] = $value;
		}

		// 姓名切成 first/last。
		if ( isset( $address['first_name'] ) ) {
			$parts                 = preg_split( '/\s+/', trim( $address['first_name'] ), 2 );
			$address['first_name'] = $parts[0];
			$address['last_name']  = $parts[1] ?? '';
		}

		if ( empty( $address['country_code'] ) ) {
			$address['country_code'] = 'tw';
		}

		return $address;
	}

	/**
	 * Handles the checkout form submission from templates/checkout-form.php.
	 * Runs the full Medusa Store API sequence: set customer/shipping info →
	 * select shipping method → create payment collection → create a
	 * 'pp_system_default' payment session → complete the cart. Any failure
	 * along the way redirects back to the checkout page with an error
	 * message instead of leaving the visitor on a blank/broken page.
	 */
	public function handle_checkout() {
		if (
			! isset( $_POST[ self::CHECKOUT_NONCE_FIELD ] ) ||
			! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST[ self::CHECKOUT_NONCE_FIELD ] ) ), self::CHECKOUT_ACTION )
		) {
			wp_die( esc_html__( 'Security check failed. Please go back and try again.', 'neverland-medusa' ) );
		}

		$redirect_to = ! empty( $_POST['nvmd_checkout_page'] )
			? sanitize_text_field( wp_unslash( $_POST['nvmd_checkout_page'] ) )
			: ( wp_get_referer() ? wp_get_referer() : home_url( '/checkout/' ) );

		$cart = $this->get_or_create_cart();

		if ( ! empty( $cart['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $cart['message'] );
		}

		if ( empty( $cart['items'] ) ) {
			$this->redirect_with_error( $redirect_to, __( 'Your cart is empty, so there is nothing to check out.', 'neverland-medusa' ) );
		}

		/**
		 * 2026-09-11：折價券套用/移除按鈕現在直接放在結帳表單裡面（跟
		 * 「送出訂單」共用同一個 `<form>`），不是另外開一個獨立表單——
		 * 使用者要求折價券輸入框要出現在「您的訂單」摘要區塊裡面
		 * （跟 `#order_review` 兩欄浮動版面綁在一起，那個版面來自佈景
		 * 真正的 WooCommerce CSS `.woocommerce-checkout #order_review
		 * {float:right}`，只有真的在同一個 `<form class="woocommerce-
		 * checkout">` 裡面才吃得到這條規則——另外開一個獨立 `<form>`
		 * 因為瀏覽器不支援表單巢狀，沒辦法放進同一個容器，會被擠到版面
		 * 最上面，不是使用者要的位置）。
		 *
		 * 用專屬的按鈕 name（`nvmd_apply_coupon`／`nvmd_remove_coupon`）
		 * 判斷這次送出是「套用/移除折價券」還是真正的「送出訂單」，在
		 * 送出訂單的真正邏輯開始之前就攔截處理完畢並導回——這裡不動
		 * `action`／nonce 欄位（兩者共用同一個 CHECKOUT_ACTION 的 nonce，
		 * 同一個表單本來就只有一個 nonce，套用折價券不需要另外驗證）。
		 */
		if ( isset( $_POST['nvmd_apply_coupon'] ) ) {
			$code = isset( $_POST['coupon_code'] ) ? sanitize_text_field( wp_unslash( $_POST['coupon_code'] ) ) : '';
			if ( '' === $code ) {
				$this->redirect_with_error( $redirect_to, __( '請輸入折價券代碼。', 'neverland-medusa' ) );
			}
			$result = $this->client->add_promotion_code( $cart['id'], $code );
			if ( ! empty( $result['error'] ) ) {
				$this->redirect_with_error( $redirect_to, $result['message'] );
			}
			if ( ! empty( $result['cart'] ) ) {
				neverland_medusa_report_cart_to_tracker( $result['cart'] );
			}
			wp_safe_redirect( add_query_arg( 'nvmd_notice', 'coupon_applied', $redirect_to ) );
			exit;
		}

		if ( isset( $_POST['nvmd_remove_coupon'] ) ) {
			$code = isset( $_POST['nvmd_remove_coupon'] ) ? sanitize_text_field( wp_unslash( $_POST['nvmd_remove_coupon'] ) ) : '';
			$result = $this->client->remove_promotion_code( $cart['id'], $code );
			if ( ! empty( $result['error'] ) ) {
				$this->redirect_with_error( $redirect_to, $result['message'] );
			}
			if ( ! empty( $result['cart'] ) ) {
				neverland_medusa_report_cart_to_tracker( $result['cart'] );
			}
			wp_safe_redirect( add_query_arg( 'nvmd_notice', 'coupon_removed', $redirect_to ) );
			exit;
		}

		// 欄位定義集中在 Neverland_Checkout_Fields，這裡依定義收 POST，
		// 不再硬寫欄位名 —— 加減欄位只要改定義檔，這段不用動。
		$billing    = $this->collect_section_input( 'billing' );
		$shipping   = $this->collect_section_input( 'shipping' );
		$additional = $this->collect_section_input( 'additional' );

		// 未勾「運送到不同的地址」時沿用帳單地址，與正式站
		// `woocommerce_ship_to_destination = billing` 的行為一致。
		$ship_elsewhere = ! empty( $_POST['ship_to_different_address'] );

		/**
		 * 2026-09-21：使用者反映「訪客下單失敗要重新填」的體驗問題——結帳表單
		 * 一路刻意不用 JS/AJAX（見檔案開頭說明），失敗時是整頁重新導向，
		 * `render_checkout()` 每次都是全新載入，訪客剛打的內容完全沒有地方
		 * 留著（`$billing_values` 只有會員登入時才從會員存的地址帶入,訪客
		 * 永遠是空的)。跟使用者討論過用瀏覽器端方案（autofill／localStorage)
		 * 或改全非同步架構,最後選定的做法：**在驗證/送出可能失敗之前,先把
		 * 這次送出的表單內容存進一個跟這張購物車綁定的短期 transient**，
		 * `render_checkout()` 重新顯示表單時讀出來預填、讀過就刪掉（見
		 * class-cart-shortcodes.php::render_checkout() 的說明)。选這個做法
		 * 而不是非同步驗證,是因為送出成功那一步本來就得整頁 POST 去綠界
		 * 付款頁（官方要求,不能用 AJAX),非同步只能處理「送出前」那一段,
		 * 卻要多維護一支跟這裡邏輯重複的乾跑驗證 API,對這個問題來說不划算
		 * ——存表單內容這個做法一樣能讓訪客不用重打，改動小很多。
		 *
		 * 存的時機是「收完 POST、知道要用哪張購物車之後，任何驗證失敗之前」
		 * ——這樣不管接下來在哪一步失敗（必填欄位、超商門市、購物車壞掉、
		 * 建立金流工作階段……),已經存好的內容都能救回來，不用在每個
		 * redirect_with_error() 呼叫點各自處理一次。不需要在送出成功時
		 * 特地清掉——`render_checkout()` 讀取時就會順手刪除（見該方法的
		 * 說明),送出成功導去綠界那一趟根本不會經過 `render_checkout()`，
		 * 這筆快照就單純留著等自然過期，不會有殘留一直被讀到的問題。
		 */
		$this->save_checkout_input_snapshot(
			$cart['id'],
			$billing['values'],
			$shipping['values'],
			$additional['values'],
			$ship_elsewhere
		);

		$email              = $billing['values']['billing_email'] ?? '';
		$shipping_option_id = isset( $_POST['shipping_option_id'] ) ? sanitize_text_field( wp_unslash( $_POST['shipping_option_id'] ) ) : '';
		$member_session     = new Neverland_Medusa_Member_Session();
		$member_token       = $member_session->get_token();

		if ( '' !== $member_token ) {
			$member_result = $this->client->get_current_customer( $member_token );
			if ( ! empty( $member_result['error'] ) || empty( $member_result['customer']['email'] ) ) {
				// 401（token 過期）跟 404（token 有效但顧客帳號已被刪除，見
				// maybe_attach_member() 的說明）都代表這個 session 回不去了，
				// 一併清掉，下次結帳才不會又卡在同一個死掉的 token 上。
				$member_result_code = ! empty( $member_result['code'] ) ? (int) $member_result['code'] : 0;
				if ( in_array( $member_result_code, array( 401, 404 ), true ) ) {
					$member_session->destroy();
				}
				$this->redirect_with_error( $redirect_to, __( '會員登入已失效，請重新登入後再結帳。', 'neverland-medusa' ) );
			}
			$email = sanitize_email( $member_result['customer']['email'] );
		}

		// 必填檢查：帳單一定要檢查；運送欄位只有勾了「不同地址」才檢查。
		$missing = $billing['missing'];
		if ( $ship_elsewhere ) {
			$missing = array_merge( $missing, $shipping['missing'] );
		}

		if ( $missing ) {
			$this->redirect_with_error(
				$redirect_to,
				sprintf(
					/* translators: %s: comma-separated list of field labels */
					__( '請填寫必填欄位：%s', 'neverland-medusa' ),
					implode( '、', $missing )
				)
			);
		}

		if ( '' === $shipping_option_id ) {
			$this->redirect_with_error( $redirect_to, __( '請選擇一種運送方式。', 'neverland-medusa' ) );
		}

		// 選了超商取貨（該出貨選項帶 ecpay_logistics_sub_type metadata)的話,
		// 一定要先透過綠界電子地圖選好門市（寫進 cart.metadata.ecpay_cvs)才能
		// 結帳——沒有門市代碼，物流單根本建不起來。這裡不能只看「有沒有選過
		// 任何門市」，要比對子類型是否吻合，否則選了 7-11 的門市卻切換成全家
		// 出貨選項會被誤判成已經選好。
		$shipping_result  = $this->client->get_shipping_options( $cart['id'] );
		$shipping_options = ! empty( $shipping_result['shipping_options'] ) ? $shipping_result['shipping_options'] : array();
		$chosen_option    = null;
		foreach ( $shipping_options as $option ) {
			if ( ( $option['id'] ?? '' ) === $shipping_option_id ) {
				$chosen_option = $option;
				break;
			}
		}
		$chosen_cvs_sub_type = $chosen_option['metadata']['ecpay_logistics_sub_type'] ?? null;

		if ( $chosen_cvs_sub_type ) {
			$cvs_selection      = $cart['metadata']['ecpay_cvs'] ?? null;
			$selection_matches  = $cvs_selection && ( $cvs_selection['logistics_sub_type'] ?? '' ) === $chosen_cvs_sub_type;
			if ( ! $selection_matches ) {
				$this->redirect_with_error( $redirect_to, __( '請先選擇超商取貨的門市，再送出訂單。', 'neverland-medusa' ) );
			}
		}

		if ( '' === $email || ! is_email( $email ) ) {
			$this->redirect_with_error( $redirect_to, __( 'Please enter a valid email address.', 'neverland-medusa' ) );
		}

		$billing_address  = $this->to_medusa_address( $billing['values'], 'billing' );
		$shipping_address = $ship_elsewhere
			? $this->to_medusa_address( $shipping['values'], 'shipping' )
			: $billing_address;

		// 訂單備註與 Line ID 等 Medusa 沒有原生欄位的資料，統一收進
		// cart metadata；key 沿用正式站命名，日後比對舊訂單 meta 才對得起來。
		$metadata = array_merge( $billing['metadata'], $shipping['metadata'], $additional['metadata'] );

		$cart_id = $cart['id'];

		if ( $metadata ) {
			$meta_result = $this->client->update_cart( $cart_id, array( 'metadata' => $metadata ) );

			// metadata 存不進去不該擋下結帳 —— 訂單本身比 Line ID 重要。
			// 但要留下記錄，否則客服會拿不到資料卻無從查起。
			if ( ! empty( $meta_result['error'] ) ) {
				neverland_medusa_log(
					sprintf(
						'Failed to persist checkout metadata for cart %s: %s',
						$cart_id,
						$meta_result['message'] ?? 'unknown error'
					)
				);
			}
		}

		$result = $this->client->set_customer_info( $cart_id, $email, $shipping_address, $member_token, $billing_address );

		/**
		 * 2026-09-21：真實客訴「超商沒辦法下單」查出來的根本原因——這張
		 * 購物車的 `customer_id` 指向一個已經被刪掉的顧客（通常是很久
		 * 以前的訪客結帳自動建立的訪客顧客，事後被 reattach-guest-orders
		 * 這個 workflow 在會員信箱驗證通過後清掉了),Medusa 的
		 * `updateCartWorkflow` 一律先用購物車存的 `customer_id` 去查
		 * 顧客,查不到就直接丟 404、完全不會退回用 email 找/建立新顧客
		 * ——而且 Store API 沒有任何方法可以把這個壞掉的 `customer_id`
		 * 從購物車上清掉,等於這張購物車永遠壞掉，每次結帳都會在這裡卡死。
		 * `nvmd_cart_id` 這個 cookie 效期 30 天，訪客舊的訪客購物車完全
		 * 可能撐過中間的顧客清理動作,帶著這個壞掉的購物車回來結帳。
		 *
		 * 修法：偵測到這個特定錯誤時，不要把 Medusa 的原始錯誤訊息丟給
		 * 客人看（之前這裡就是直接這樣做,才會出現畫面上那句英文錯誤)，
		 * 改成建立一個全新的購物車、把原本購物車裡的商品搬過去、換掉
		 * cookie，再重試一次——這樣客人不用自己發現購物車壞了、清 cookie
		 * 重來，全部在背景处理掉，最多只是購物車內容需要重新確認一次。
		 */
		if ( ! empty( $result['error'] ) && $this->is_stale_cart_customer_error( $result ) ) {
			$migrated = $this->migrate_cart_to_fresh_customer( $cart, $metadata );

			if ( empty( $migrated['error'] ) ) {
				$cart_id = $migrated['cart']['id'];
				$result  = $this->client->set_customer_info( $cart_id, $email, $shipping_address, $member_token, $billing_address );
			}
		}

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '您的購物車發生問題，請重新整理頁面後再試一次。', 'neverland-medusa' ) );
		}

		$result = $this->client->add_shipping_method( $cart_id, $shipping_option_id );
		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $result['message'] );
		}

		$result = $this->client->create_payment_collection( $cart_id );
		if ( ! empty( $result['error'] ) || empty( $result['payment_collection']['id'] ) ) {
			$this->redirect_with_error(
				$redirect_to,
				! empty( $result['message'] ) ? $result['message'] : __( 'Could not create a payment collection for this cart.', 'neverland-medusa' )
			);
		}

		$payment_collection_id = $result['payment_collection']['id'];

		$payment_methods = Neverland_Checkout_Fields::get_payment_methods();
		$selected_method = isset( $_POST['payment_method'] ) ? sanitize_text_field( wp_unslash( $_POST['payment_method'] ) ) : '';

		if ( '' === $selected_method || ! isset( $payment_methods[ $selected_method ] ) ) {
			// 送進來的值不在清單內就當作沒選 —— 不要把未知字串轉發給後端。
			$selected_method = (string) array_key_first( $payment_methods );
		}

		$choose_payment = $payment_methods[ $selected_method ]['choose_payment'] ?? null;

		if ( null === $choose_payment ) {
			// 銀行轉帳等不經綠界的方式：目前後端沒有對應的 provider，
			// 硬送過去只會拿到 INVALID_DATA。先擋在這裡並說明，不要讓
			// 顧客填完整張表單才失敗在一個看不懂的錯誤上。
			//
			// TODO: 接上人工匯款流程（顯示匯款帳號 + 客服對帳）後移除。
			$this->redirect_with_error(
				$redirect_to,
				__( '銀行轉帳目前尚未開放，請改選其他付款方式。', 'neverland-medusa' )
			);
		}

		// ecpay-payment 模組的 `data.payment_method` 收的是**綠界的**
		// ChoosePayment 值（Credit / ATM / BARCODE），不是我們前台的
		// 方式 id；模組對未知值會丟 INVALID_DATA 而不是靜默退回信用卡。
		$session_data = array(
			'payment_method' => $choose_payment,
		);

		$result = $this->client->create_payment_session( $payment_collection_id, self::ECPAY_PROVIDER_ID, $session_data );
		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, $result['message'] );
		}

		// 找出綠界的 payment session，取出它產生的付款表單參數。
		$ecpay_session = null;
		foreach ( $result['payment_collection']['payment_sessions'] ?? array() as $session ) {
			if ( ( $session['provider_id'] ?? '' ) === self::ECPAY_PROVIDER_ID ) {
				$ecpay_session = $session;
				break;
			}
		}

		$action_url = $ecpay_session['data']['action_url'] ?? '';
		$params     = $ecpay_session['data']['params'] ?? array();

		if ( ! $action_url || empty( $params['CheckMacValue'] ) ) {
			$this->redirect_with_error(
				$redirect_to,
				__( '無法建立綠界付款資料，請稍後再試或聯繫客服。', 'neverland-medusa' )
			);
		}

		// ⚠️ 這裡**刻意不呼叫 complete_cart()**。
		//
		// 購物車要等綠界確認收到款項之後才能轉成訂單，而且那件事是由
		// 綠界的伺服器回呼（ReturnURL）觸發 Medusa 的 processPaymentWorkflow
		// 自動完成的，不需要（也不該）由前台代勞：
		//   - 若在導轉前就 complete，等於還沒收到錢就成立訂單
		//   - 若等消費者付完款導回前台才 complete，客人只要關掉分頁就會變成
		//     「錢收了但沒有訂單」——這是最典型的金流事故
		//
		// 購物車 cookie 也要保留：付款失敗或中途放棄時，消費者回來還能繼續結帳。
		// 訂單成立後由 render_order_result() 依 Medusa 的實際狀態才清除。
		$this->render_ecpay_redirect_form( $action_url, $params );
	}

	/**
	 * 判斷 `set_customer_info()` 的失敗，是不是「購物車的 customer_id
	 * 指向一個已經被刪掉的顧客」這個特定情況——見 handle_checkout() 裡
	 * 呼叫端的說明。用字串比對是因為 Medusa 這個錯誤沒有專屬錯誤碼，
	 * 只有 `MedusaError.Types.NOT_FOUND` 通用型別，訊息文字是官方
	 * 核心程式碼寫死的固定格式（"Customer with id: X was not found"),
	 * 不是這個外掛自己組的字串。
	 *
	 * @param array $result client 方法回傳的 error 陣列。
	 * @return bool
	 */
	private function is_stale_cart_customer_error( array $result ): bool {
		if ( 404 !== (int) ( $result['code'] ?? 0 ) ) {
			return false;
		}

		$message = $result['message'] ?? '';

		return is_string( $message )
			&& false !== strpos( $message, 'Customer with id' )
			&& false !== strpos( $message, 'was not found' );
	}

	/**
	 * 把一張壞掉的購物車（customer_id 指向已刪除的顧客,Store API 沒有
	 * 任何方法可以清掉這個欄位)搬到一張全新的購物車上——建立新購物車、
	 * 把商品一件一件加回去、原本寫過的 metadata 也重新寫一次，最後換掉
	 * cookie。呼叫端要自己用回傳的新 cart id 重試原本失敗的動作。
	 *
	 * 商品搬得過去，但客人在結帳表單上已經填好的帳單/收件資訊不會遺失
	 * ——那些資料本來就还在同一次 handle_checkout() 呼叫的變數裡，不需要
	 * 靠這張購物車保存。
	 *
	 * @param array $old_cart 壞掉的購物車（要有 region_id／items[].variant_id／quantity)。
	 * @param array $metadata 要重新寫回新購物車的 metadata（可為空陣列)。
	 * @return array ['cart' => [...]] on success, or an ['error' => true, ...] shape.
	 */
	private function migrate_cart_to_fresh_customer( array $old_cart, array $metadata ) {
		$region_id = $old_cart['region_id'] ?? '';

		if ( '' === $region_id ) {
			return array( 'error' => true, 'message' => 'Missing region_id on the cart being migrated.' );
		}

		$created = $this->client->create_cart( $region_id );

		if ( ! empty( $created['error'] ) || empty( $created['cart']['id'] ) ) {
			return ! empty( $created['error'] ) ? $created : array( 'error' => true, 'message' => 'Failed to create a replacement cart.' );
		}

		$new_cart_id = $created['cart']['id'];

		foreach ( (array) ( $old_cart['items'] ?? array() ) as $item ) {
			$variant_id = $item['variant_id'] ?? '';
			$quantity   = (int) ( $item['quantity'] ?? 0 );

			if ( '' === $variant_id || $quantity < 1 ) {
				continue;
			}

			// 個別商品搬失敗（例如同時缺貨)不該讓整個修復動作失敗——
			// 少一件商品的購物車，也好過完全卡死結帳不了。
			$this->client->add_line_item( $new_cart_id, $variant_id, $quantity );
		}

		// 用合併、不是整包覆蓋——舊購物車的 metadata 裡可能已經有
		// `ecpay_cvs`（超商取貨門市選擇,見 checkout-form.php 開頭的說明),
		// 這是結帳表單欄位以外、透過綠界地圖回呼另外寫進去的資料，如果
		// 這裡整包用表單的 $metadata 覆蓋掉，客人選好的門市就會在搬購物車
		// 的過程中悄悄不見。
		$merged_metadata = array_merge( (array) ( $old_cart['metadata'] ?? array() ), $metadata );

		if ( $merged_metadata ) {
			$this->client->update_cart( $new_cart_id, array( 'metadata' => $merged_metadata ) );
		}

		$this->set_cart_id_cookie( $new_cart_id );

		return $this->client->get_cart( $new_cart_id );
	}

	/**
	 * 2026-09-21：結帳表單失敗重新導向後，讓訪客不用重新填一次的暫存機制
	 * ——見 handle_checkout() 收完表單輸入那段的完整說明。這裡只是
	 * key-naming 集中在一個地方，讀（class-cart-shortcodes.php::
	 * render_checkout()）跟寫（這裡)才不會各自組出不一樣的 key。
	 *
	 * 用 cart id 當 key 而不是另外發一個 cookie/nonce：`nvmd_cart_id`
	 * 這個 cookie 本來就是這個外掛用來識別「這是同一個訪客」的依據，效期
	 * 30 天，重複使用它不需要新增任何 state。TTL 給 15 分鐘——夠訪客把
	 * 表單填完、被擋一次、看訊息、修正後再送一次，不需要活更久（真的放著
	 * 沒管的訪客，重新整理後看到空表單也合理，不是這個修法要解決的情境）。
	 *
	 * @param string $cart_id
	 * @return string
	 */
	private static function checkout_input_snapshot_key( string $cart_id ): string {
		return 'nvmd_checkout_input_' . md5( $cart_id );
	}

	/**
	 * @param string $cart_id
	 * @param array  $billing_values
	 * @param array  $shipping_values
	 * @param array  $additional_values
	 * @param bool   $ship_elsewhere
	 */
	private function save_checkout_input_snapshot(
		string $cart_id,
		array $billing_values,
		array $shipping_values,
		array $additional_values,
		bool $ship_elsewhere
	) {
		set_transient(
			self::checkout_input_snapshot_key( $cart_id ),
			array(
				'billing'        => $billing_values,
				'shipping'       => $shipping_values,
				'additional'     => $additional_values,
				'ship_elsewhere' => $ship_elsewhere,
			),
			15 * MINUTE_IN_SECONDS
		);
	}

	/**
	 * 讀出並刪除（一次性)這張購物車最近一次結帳失敗時存下的表單內容，
	 * 給 class-cart-shortcodes.php::render_checkout() 用來預填表單。
	 * 沒有存過（第一次結帳、或已經被讀過一次)就回傳 null。
	 *
	 * @param string $cart_id
	 * @return array{billing: array, shipping: array, additional: array, ship_elsewhere: bool}|null
	 */
	public static function consume_checkout_input_snapshot( string $cart_id ) {
		$key      = self::checkout_input_snapshot_key( $cart_id );
		$snapshot = get_transient( $key );

		if ( false === $snapshot || ! is_array( $snapshot ) ) {
			return null;
		}

		delete_transient( $key );

		return array(
			'billing'        => (array) ( $snapshot['billing'] ?? array() ),
			'shipping'       => (array) ( $snapshot['shipping'] ?? array() ),
			'additional'     => (array) ( $snapshot['additional'] ?? array() ),
			'ship_elsewhere' => ! empty( $snapshot['ship_elsewhere'] ),
		);
	}

	/**
	 * 輸出一個自動送出的表單，把消費者的瀏覽器導到綠界付款頁。
	 *
	 * 綠界 AIO 只接受表單 POST，不能用 GET 導轉（參數過長、且 CheckMacValue
	 * 出現在網址列會被記錄在各種日誌裡），所以必須用這種方式。
	 *
	 * @param string $action_url 綠界付款頁網址
	 * @param array  $params     已含 CheckMacValue 的表單欄位
	 */
	protected function render_ecpay_redirect_form( string $action_url, array $params ) {
		// 送出前把既有輸出清乾淨，避免任何 notice/warning 破壞表單頁
		while ( ob_get_level() > 0 ) {
			ob_end_clean();
		}

		nocache_headers();
		header( 'Content-Type: text/html; charset=utf-8' );

		?>
<!DOCTYPE html>
<html lang="zh-TW">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<title><?php esc_html_e( '正在前往綠界付款…', 'neverland-medusa' ); ?></title>
	<style>
		body { font-family: -apple-system, "PingFang TC", "Microsoft JhengHei", sans-serif;
		       display: flex; align-items: center; justify-content: center;
		       min-height: 100vh; margin: 0; color: #333; }
		.nvmd-redirect { text-align: center; }
		.nvmd-redirect__spinner { width: 32px; height: 32px; margin: 0 auto 16px;
		       border: 3px solid #e4e4e4; border-top-color: #333; border-radius: 50%;
		       animation: nvmd-spin 0.8s linear infinite; }
		@keyframes nvmd-spin { to { transform: rotate(360deg); } }
		.nvmd-redirect__note { font-size: 13px; color: #888; margin-top: 12px; }
	</style>
</head>
<body>
	<div class="nvmd-redirect">
		<div class="nvmd-redirect__spinner"></div>
		<p><?php esc_html_e( '正在前往綠界付款頁面，請勿關閉視窗…', 'neverland-medusa' ); ?></p>

		<form id="nvmd-ecpay-form" method="post" action="<?php echo esc_url( $action_url ); ?>">
			<?php foreach ( $params as $key => $value ) : ?>
				<input type="hidden" name="<?php echo esc_attr( $key ); ?>" value="<?php echo esc_attr( $value ); ?>" />
			<?php endforeach; ?>
			<noscript>
				<p><?php esc_html_e( '您的瀏覽器未啟用 JavaScript，請點擊下方按鈕繼續。', 'neverland-medusa' ); ?></p>
				<button type="submit"><?php esc_html_e( '前往付款', 'neverland-medusa' ); ?></button>
			</noscript>
		</form>

		<p class="nvmd-redirect__note">
			<?php esc_html_e( '若畫面沒有自動跳轉，請檢查瀏覽器是否封鎖了表單送出。', 'neverland-medusa' ); ?>
		</p>
	</div>
	<script>document.getElementById('nvmd-ecpay-form').submit();</script>
</body>
</html>
		<?php
		exit;
	}

	/**
	 * Redirect back to $url with an error notice query arg and stop
	 * execution, so a failure at any step of add-to-cart/checkout ends in a
	 * readable message instead of a blank/fatal page.
	 *
	 * @param string $url
	 * @param string $message
	 */
	protected function redirect_with_error( string $url, string $message ) {
		$url = add_query_arg(
			array(
				'nvmd_notice' => 'error',
				'nvmd_msg'    => rawurlencode( $message ),
			),
			$url
		);

		wp_safe_redirect( $url );
		exit;
	}
}
