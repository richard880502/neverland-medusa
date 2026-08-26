<?php
/**
 * Keeps the WooCommerce-compatible checkout markup styled now that
 * WooCommerce itself is permanently gone from this architecture.
 *
 * ## 問題
 *
 * 結帳樣板刻意沿用 WooCommerce 的 class（`.woocommerce-checkout`、
 * `#customer_details`、`.form-row`…），好讓 OceanWP 與其他針對
 * WooCommerce 寫的模板直接套用。但那些樣式原本的**載入條件**綁在
 * WooCommerce 是否啟用：
 *
 *   themes/oceanwp/functions.php:172
 *     define( 'OCEANWP_WOOCOMMERCE_ACTIVE', class_exists( 'WooCommerce' ) );
 *
 *   themes/oceanwp/inc/woocommerce/woocommerce-config.php:766
 *     wp_enqueue_style( 'oceanwp-woocommerce', OCEANWP_CSS_DIR_URI . 'woo/woocommerce.min.css' );
 *
 * `woo/woocommerce.min.css`（96KB，含 `#customer_details`、
 * `.woocommerce-checkout`、`.form-row-first/last/wide` 等結帳版面規則）
 * **檔案還在佈景裡**，只是 WooCommerce 不存在時沒有人 enqueue 它。
 *
 * ## 做法
 *
 * 這個外掛現在是唯一的購物車/結帳方案，WooCommerce 不會再被啟用，所以
 * 這裡固定接手載入佈景那支樣式，**不再判斷 `class_exists('WooCommerce')`**
 * ——2026-08-19 曾經試過保留這個判斷式（WC 還在時讓佈景自己載入、避免
 * 重複），結果在 staging 上跟 Jetpack Boost 的 Critical CSS／合併 CSS
 * 快取機制衝突：那個快取只在 `save_post`／換佈景／手動重新產生時才更新，
 * 完全看不到「WooCommerce 被停用」這種外掛層級的狀態變化，導致快取永遠
 * 停留在「WooCommerce 還在、不用載入補償樣式」的舊快照，即使 WooCommerce
 * 真的關閉了，補償樣式也不會出現在最終頁面上，購物車版面因此跑掉。拿掉
 * 條件式判斷、固定載入，才能讓 Jetpack Boost 的快取內容跟實際的
 * enqueue 清單保持一致。唯一的代價是：如果這個外掛未來被安裝到「剛好
 * 也還開著 WooCommerce」的其他網站，會多一個指向同一個檔案的重複
 * `<link>` 標籤——瀏覽器對同網址的請求會直接用快取，沒有實際成本。
 *
 * 另外補一支 `checkout-compat.css`，補齊原本由 WooCommerce **外掛自己**
 * 提供的 `woocommerce-layout.css` 中、結帳頁實際會用到的少數規則
 * （那支檔案隨外掛一起消失，佈景沒有對應內容），以及佈景自己也沒有的
 * 幾條防呆規則（見檔案內註解）。
 *
 * @package Neverland_Medusa
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Checkout_Assets {

	/**
	 * 佈景內 WooCommerce 樣式的相對路徑（相對於佈景根目錄）。
	 *
	 * 用 min 版與非 min 版兩個候選，避免不同 OceanWP 版本檔名差異。
	 *
	 * @var string[]
	 */
	protected static $theme_style_candidates = array(
		'assets/css/woo/woocommerce.min.css',
		'assets/css/woo/woocommerce.css',
	);

	public function __construct() {
		// 見 force_customizer_woocommerce_css() 的說明。
		add_action( 'init', array( $this, 'force_customizer_woocommerce_css' ) );

		// 見 add_woocommerce_body_classes() 的說明。
		add_filter( 'body_class', array( $this, 'add_woocommerce_body_classes' ) );

		// priority 20：晚於佈景自己的 enqueue，才能正確判斷是否已載入。
		add_action( 'wp_enqueue_scripts', array( $this, 'maybe_enqueue_theme_woo_styles' ), 20 );

		// 真正的 /cart/ /checkout/ 換成 Medusa 短代碼後，WordPress 仍然把這兩頁
		// 登記為 WooCommerce 的官方購物車／結帳頁（wc_get_page_id()），is_checkout()
		// 因此還是回傳 true，WooCommerce 會照樣載入自己的 wc-checkout 腳本。
		// 那支腳本一載入就會在背景打一個 update_order_review AJAX 更新訂單摘要，
		// 而我們的頁面沒有它期待的 #order_review 結構／nonce，AJAX 失敗後
		// checkout.js 會在畫面最上方插入「您的連線已經逾期」錯誤橫幅——伺服器端
		// 渲染其實完全正常，這個錯誤純粹是客戶端 JS 誤判造成的。
		add_action( 'wp_enqueue_scripts', array( $this, 'maybe_dequeue_woocommerce_checkout_scripts' ), 100 );
	}

	/**
	 * OceanWP 的「自訂 WooCommerce 外觀」CSS 產生器
	 * （`inc/customizer/css-output/woocommerce.php`，1500+ 行，讀取
	 * Customizer 裡每一個 `ocean_woo_*` theme_mod、組成一段 CSS 字串,掛在
	 * `ocean_head_css` 這個 filter 上,最後印在 `<head>` 裡）——這支檔案本身
	 * 只讀 `get_theme_mod()`,完全沒有呼叫任何 `WC()`/`wc_*()`,跟 WooCommerce
	 * 外掛是否真的啟用無關,但 `inc/customizer/css-output/css.php` 只在
	 * `OCEANWP_WOOCOMMERCE_ACTIVE` 為真時才 `require` 它。WooCommerce 停用
	 * 後，正式站在 Customizer 裡設定過的每一項 WooCommerce 外觀客製
	 * （2026-08-20 實際踩到的例子：頭部購物車下拉框寬度從正式站設定的
	 * 300px，在 staging 上因為這段 CSS 沒被印出來，退回佈景檔案裡寫死的
	 * 350px 預設值，也就是使用者說的「比例跟正式站不一樣、有點太大」——同一
	 * 支檔案還蓋了選單圖示大小/顏色、購物車頁跟結帳頁的版面寬度等好幾十項,
	 * 全部都受同一個問題影響,不只是這一個下拉框)都會安靜消失,沒有任何錯誤
	 * 訊息,退回佈景檔案裡寫死的預設值。
	 *
	 * 修法跟上面 `maybe_enqueue_theme_woo_styles()` 是同一個思路：這個外掛
	 * 就是唯一的購物車方案，WooCommerce 不會再被啟用，所以自己把佈景原本
	 * 那個條件式擋住的檔案直接 `require` 進來，不改佈景任何檔案本身
	 * （之後佈景更新也不會被覆蓋掉）。`class_exists()` 檢查是防呆，不是真的
	 * 預期會撞到——這個站台的 WooCommerce 永遠不會重新啟用，但如果哪天真的
	 * 啟用了，佈景自己的 `css-output/css.php` 會搶先 require，這裡就不重複載入。
	 */
	public function force_customizer_woocommerce_css() {
		if ( class_exists( 'OceanWP_Customize_WooCommerce_CSS' ) ) {
			return;
		}

		$path = get_template_directory() . '/inc/customizer/css-output/woocommerce.php';

		if ( file_exists( $path ) ) {
			require $path;
		}
	}

	/**
	 * 固定接手載入佈景的 woo 樣式——不再判斷 WooCommerce 是否啟用，見檔頭
	 * 說明為什麼這裡刻意拿掉那個條件式判斷（跟 Jetpack Boost 的 Critical
	 * CSS 快取衝突，快取看不到外掛層級的狀態變化）。
	 */
	public function maybe_enqueue_theme_woo_styles() {
		$type = $this->get_medusa_commerce_page_type();

		if ( '' === $type ) {
			return;
		}

		$url = $this->locate_theme_style();

		if ( $url ) {
			wp_enqueue_style(
				'neverland-medusa-theme-woo',
				$url,
				array(),
				NEVERLAND_MEDUSA_VERSION
			);
		}

		// checkout-compat.css／checkout.js 補的是結帳頁專屬的規則（付款方式
		// 切換、超商取貨地址欄位）——會員帳號頁不需要，也沒有對應的 DOM
		// 結構，載入了只是浪費一個請求。
		if ( 'account' !== $type ) {
			$this->enqueue_compat_layer();
		}
	}

	/**
	 * 補齊 WooCommerce 外掛自身樣式中、結帳頁需要而佈景沒有的部分。
	 */
	protected function enqueue_compat_layer() {
		$path = NEVERLAND_MEDUSA_PATH . 'assets/css/checkout-compat.css';

		if ( file_exists( $path ) ) {
			wp_enqueue_style(
				'neverland-medusa-checkout-compat',
				NEVERLAND_MEDUSA_URL . 'assets/css/checkout-compat.css',
				array(),
				NEVERLAND_MEDUSA_VERSION
			);
		}

		// 付款方式說明切換與超商取貨的地址欄位隱藏。刻意用原生 JS 且不
		// 相依 jQuery —— WooCommerce 的 checkout.js 停用後就不在了。
		$script = NEVERLAND_MEDUSA_PATH . 'assets/js/checkout.js';

		if ( file_exists( $script ) ) {
			wp_enqueue_script(
				'neverland-medusa-checkout',
				NEVERLAND_MEDUSA_URL . 'assets/js/checkout.js',
				array(),
				NEVERLAND_MEDUSA_VERSION,
				true
			);
		}
	}

	/**
	 * 找出佈景（含子佈景）裡可用的 woo 樣式檔網址。
	 *
	 * @return string 找不到時回傳空字串。
	 */
	protected function locate_theme_style() {
		foreach ( self::$theme_style_candidates as $relative ) {
			// 子佈景優先，與 WordPress 樣板階層一致。
			$child = get_stylesheet_directory() . '/' . $relative;
			if ( file_exists( $child ) ) {
				return get_stylesheet_directory_uri() . '/' . $relative;
			}

			$parent = get_template_directory() . '/' . $relative;
			if ( file_exists( $parent ) ) {
				return get_template_directory_uri() . '/' . $relative;
			}
		}

		return '';
	}

	/**
	 * 這一頁是否需要 WooCommerce 版面樣式。
	 *
	 * 只在購物車／結帳／會員帳號頁載入，不讓 96KB 的樣式拖累其他頁面。
	 *
	 * 刻意不能只查 `$post->post_content`：正式換成 Medusa 的頁面走 Elementor
	 * 的「shortcode 小工具」，`post_content` 本身是空字串，短代碼實際存在
	 * `_elementor_data` 這個 postmeta 裡的 JSON 中。只查 post_content 會讓
	 * 這個判斷式對 /cart/ /checkout/ 這種真正換過頁的網址永遠回傳 false
	 * （在 /medusa-cart-test/ 這類「post_content 本身就是短代碼文字」的測試頁
	 * 上不會出現這個問題，因為兩種來源都吃得到，所以最初沒被抓到）。
	 *
	 * @return bool
	 */
	protected function is_medusa_commerce_page() {
		return '' !== $this->get_medusa_commerce_page_type();
	}

	/**
	 * Same detection as `is_medusa_commerce_page()`, but distinguishes which
	 * of the shortcodes is present — needed by `add_woocommerce_body_classes()`
	 * below, which has to know cart vs. checkout vs. account specifically,
	 * not just "is this any of them."
	 *
	 * `member` 對應的是 `[medusa_member_account]`（會員登入／註冊／訂單查詢
	 * 那頁）。回傳值刻意用 `account`，不是 `member`——WooCommerce 原生的
	 * body class 是 `woocommerce-account`（`wc_get_page_id('myaccount')`
	 * 對應的 endpoint class），CSS 裡也是照這個字串在配對規則，跟這裡的
	 * shortcode 名稱本身無關，回傳自創的 `member` 會讓
	 * `add_woocommerce_body_classes()` 拼出 `woocommerce-member`，對不上
	 * 樣式檔案裡真正在用的 class，補償樣式一樣會套不上去。
	 *
	 * @return string 'cart', 'checkout', 'account', or '' if none.
	 */
	protected function get_medusa_commerce_page_type() {
		if ( ! is_page() ) {
			return '';
		}

		$post = get_post();

		if ( ! $post instanceof WP_Post ) {
			return '';
		}

		$elementor_data = get_post_meta( $post->ID, '_elementor_data', true );

		$shortcode_to_type = array(
			'medusa_checkout'       => 'checkout',
			'medusa_cart'           => 'cart',
			'medusa_member_account' => 'account',
		);

		foreach ( $shortcode_to_type as $shortcode => $type ) {
			if (
				has_shortcode( $post->post_content, $shortcode )
				|| ( $elementor_data && false !== strpos( $elementor_data, $shortcode ) )
			) {
				return $type;
			}
		}

		return '';
	}

	/**
	 * WooCommerce's own `wc_body_class()` (`wc-template-functions.php`) adds
	 * `woocommerce`/`woocommerce-page` plus `woocommerce-cart`/
	 * `-checkout`/`-shop`/etc. depending on `is_cart()`/`is_checkout()`/etc.
	 * — those conditional-tag functions no longer exist at all now that the
	 * WooCommerce plugin itself is deactivated (confirmed 2026-08-20: no
	 * `/wp-content/plugins/woocommerce/` script/style is enqueued on any
	 * page), so nothing calls that filter and `<body>` silently loses these
	 * classes. Found because `.woocommerce-cart table.cart img{max-width:60px}`
	 * (and presumably many more `.woocommerce-cart .woocommerce-checkout`-
	 * scoped rules throughout the theme's 96KB stylesheet) never matched
	 * without this exact ancestor class — the cart-page thumbnail rendered
	 * at its raw ~550px width instead of the intended 60px, the same "right
	 * classes on the element, missing ancestor class higher up" shape as the
	 * mini-cart's `.widget_shopping_cart` gap above.
	 *
	 * Deliberately only replicates the cart/checkout/account branch of the
	 * real function, not the full `is_shop()`/endpoint-class logic — this
	 * plugin's `/product/`, `/category/`, and `/shop/` routes already have
	 * their own independent `nvmd-*`-namespaced CSS (see
	 * [[neverland_medusa_elementor_poc]] Phase 7) specifically so they
	 * *don't* need to depend on WooCommerce-scoped body classes. Cart/
	 * checkout kept the "reuse WooCommerce's real classes" approach since
	 * Phase 5/6/10; `[medusa_member_account]` (帳號登入／訂單查詢頁) joined
	 * the same approach later for the same reason — the template reuses
	 * real `.woocommerce`/`.shop_table`/`.woocommerce-orders-table` class
	 * names, so it needs the exact same ancestor `woocommerce`/
	 * `woocommerce-account` body classes to actually match anything in the
	 * theme's stylesheet.
	 */
	public function add_woocommerce_body_classes( $classes ) {
		$type = $this->get_medusa_commerce_page_type();

		if ( '' === $type ) {
			return $classes;
		}

		$classes[] = 'woocommerce';
		$classes[] = 'woocommerce-page';
		$classes[] = 'woocommerce-' . $type;

		// OceanWP 的 #customer_login 版面有兩種 Customizer 選項：
		// account-original-style（只顯示登入，註冊要點連結才切換出來）跟
		// account-side-style（登入／註冊左右並排，都同時可見）。這裡的
		// member-account.php 樣板本來就是兩個表單同時顯示（不是切換式），
		// 跟 account-side-style 的呈現方式一致，所以固定加這個 class，
		// 不用去猜 Customizer 目前設定的是哪一種。
		if ( 'account' === $type ) {
			$classes[] = 'account-side-style';
		}

		return $classes;
	}

	/**
	 * 停用 WooCommerce 在這一頁自己的結帳腳本。
	 *
	 * 只 dequeue `wc-checkout`（觸發 update_order_review AJAX 的那支），不動
	 * `woocommerce-general`／`wc-cart-fragments` 等其他腳本，避免影響本頁
	 * 以外、WooCommerce 仍在正常服務的其他頁面。
	 */
	public function maybe_dequeue_woocommerce_checkout_scripts() {
		if ( ! $this->is_medusa_commerce_page() ) {
			return;
		}

		wp_dequeue_script( 'wc-checkout' );
		wp_deregister_script( 'wc-checkout' );
	}
}
