<?php
/**
 * OceanWP header cart icon, re-pointed at the Medusa cart.
 *
 * OceanWP's own cart icon (inc/woocommerce/woocommerce-config.php,
 * OceanWP_WooCommerce_Config::menu_cart_icon(), hooked on
 * `wp_nav_menu_items`) only registers when WooCommerce is active
 * (OCEANWP_WOOCOMMERCE_ACTIVE), and it reads `WC()->cart` directly. Since
 * this site's checkout now runs entirely on Medusa, WooCommerce being
 * deactivated makes that icon disappear rather than error — this class
 * reproduces the same `<li>` insertion point and the same CSS classes
 * (`wcmenucart`, `wcmenucart-details count`, `woo-menu-icon`) so the
 * theme's existing stylesheet renders it identically, just backed by the
 * Medusa cart's cookie/API instead of `WC()->cart`.
 *
 * Read-only: this never creates a cart. If the visitor has no
 * Neverland_Cart_Controller::COOKIE_NAME cookie yet, it just shows a 0
 * count rather than calling the Medusa API or creating a cart on every
 * page view.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_OceanWP_Cart_Icon {

	public function __construct() {
		// Themes (incl. OceanWP's functions.php) load AFTER plugins, so
		// checking for theme functions here — this class is constructed
		// from a `plugins_loaded` callback — would always fail. Defer the
		// actual capability check + filter registration to `init`, by
		// which point the theme has fully loaded.
		add_action( 'init', array( $this, 'maybe_register' ) );

		// WooCommerce 仍啟用，但 /cart/ /checkout/ 這兩頁已經換成 Medusa 短代碼
		// （見 PRODUCTION_MIGRATION_GUIDE.md 6.1）——真實的購物車活動全部發生
		// 在 Medusa，WooCommerce 自己的 WC()->cart 從此以後永遠是空的。
		// OceanWP 的頁首圖示（inc/woocommerce/woocommerce-helpers.php 的
		// oceanwp_wcmenucart_menu_item()）直接呼叫
		// WC()->cart->get_cart_contents_count()，沒有其他覆寫點，但那個方法
		// 本身有跑官方 filter：
		//   return apply_filters( 'woocommerce_cart_contents_count', ... );
		// 接住這個 filter，讓 OceanWP 既有圖示顯示 Medusa 的真實數量，不用
		// 動版面、也不會冒出第二個重複的圖示。
		add_filter( 'woocommerce_cart_contents_count', array( $this, 'filter_woocommerce_cart_count' ) );

		// ⚠️ 光有上面那個 filter 還不夠——WP Rocket 有一個「WooCommerce 空
		// 購物車快取」功能（預設開啟，見
		// wp-rocket/inc/ThirdParty/Plugins/Ecommerce/WooCommerceSubscriber.php
		// 的 serve_cache_empty_cart()，掛在 `init` priority 11）：只要它判斷
		// WooCommerce 自己的購物車是空的，就會直接吐出一份**寫死的靜態快取
		// 內容**並立刻 die()，完全在我們的 filter 有機會執行之前就結束請求。
		//
		// 橋接期間 WooCommerce 自己的購物車**永遠**是空的（真正的購物車活動
		// 都在 Medusa），所以 WP Rocket 會把每一位訪客都當成空購物車，全站
		// 統一吐出同一份快取——不管 Medusa 那邊實際有幾件商品。這個問題比
		// 上面的 filter 更隱蔽：`has_filter()` 檢查得過、單獨呼叫
		// `get_cart_contents_count()` 也算得出正確數字，但實際 HTTP 請求
		// （尤其 `wc-ajax=get_refreshed_fragments`）完全不會執行到那段程式碼
		// ——是實測寫除錯訊息進檔案、追蹤到請求連 filter callback 都沒進去，
		// 才追到 WP Rocket 這一層，不是憑空猜的。
		//
		// WP Rocket 官方就留了這個 filter 給這種情境用，不用改外掛檔案：
		add_filter( 'rocket_cache_wc_empty_cart', '__return_false' );

		// ⚠️ 上面兩個修完之後，count 仍然會在「加入購物車後移除」這種場景
		// 中卡在舊數字——這次不是伺服器端的問題：直接用 fetch(no-store)
		// 重新取得同一頁 HTML，count 已經是對的（例如移除後正確吐出 0）。
		// 問題出在瀏覽器端：WooCommerce 內建的 `wc-cart-fragments` 腳本
		// （woocommerce/assets/js/frontend/cart-fragments.js）在每一頁載入
		// 時，都會用 sessionStorage 裡上一次快取的 `wc_fragments_*` 內容
		// 覆蓋掉 `.wcmenucart-details count` 這個節點，蓋掉我們剛剛伺服器端
		// 算對的數字。它只有在自己發出的 wc-ajax=add_to_cart／
		// get_refreshed_fragments 等 AJAX 呼叫回來時才會更新這份快取；但
		// 橋接期間所有購物車動作都是本外掛的 admin-post.php 表單提交 + 整頁
		// redirect（刻意不用 JS/AJAX，見 class-cart-controller.php），這支
		// 腳本永遠沒有機會知道購物車變了，快取因此永遠停在建立當下的數字。
		//
		// 真正的購物車活動全部搬到 Medusa 後，WooCommerce 自己這支「保持
		// mini-cart 同步」的腳本已經沒有存在意義，站台全站直接停用它，而
		// 不是只在 /cart/ /checkout/ 這兩頁——因為頁首圖示是每一頁的
		// nav menu 都會出現，不是只有這兩頁。
		add_action( 'wp_enqueue_scripts', array( $this, 'dequeue_cart_fragments' ), 100 );
	}

	/**
	 * 全站停用 wc-cart-fragments，見上面建構子內的註解。
	 */
	public function dequeue_cart_fragments() {
		wp_dequeue_script( 'wc-cart-fragments' );
		wp_deregister_script( 'wc-cart-fragments' );
	}

	/**
	 * @param int $count WooCommerce 自己算出來的數量（橋接期間永遠是 0）。
	 * @return int
	 */
	public function filter_woocommerce_cart_count( $count ) {
		// WooCommerce 已停用時（未來完成遷移後），交回下面 append_cart_icon()
		// 的路徑處理，這個 filter 根本不會被呼叫，不會有衝突。
		return $this->get_cart_count();
	}

	public function maybe_register() {
		// WooCommerce 還在的期間，上面的 filter_woocommerce_cart_count() 已經
		// 讓 OceanWP 自己的圖示顯示正確數量，這裡不需要再插入第二個圖示
		// （插了就會變成同一個位置出現兩個購物袋，是重複，不是備援）。
		// 這條路徑只在 WooCommerce 真的被停用後才會啟用。
		if ( class_exists( 'WooCommerce' ) ) {
			return;
		}

		if ( ! function_exists( 'oceanwp_header_style' ) ) {
			return; // Not running on OceanWP.
		}

		add_filter( 'wp_nav_menu_items', array( $this, 'append_cart_icon' ), 10, 2 );
	}

	/**
	 * @param string   $items
	 * @param stdClass $args
	 * @return string
	 */
	public function append_cart_icon( $items, $args ) {
		if ( 'main_menu' !== ( $args->theme_location ?? '' ) ) {
			return $items;
		}

		if (
			class_exists( '\Elementor\Plugin' )
			&& \Elementor\Plugin::$instance->editor->is_edit_mode()
		) {
			return $items;
		}

		return $items . $this->render_icon();
	}

	private function render_icon(): string {
		$count    = $this->get_cart_count();
		$cart_url = $this->get_cart_page_url();

		ob_start();
		?>
		<li class="woo-menu-icon wcmenucart-toggle-drop_down">
			<a href="<?php echo esc_url( $cart_url ); ?>" class="wcmenucart">
				<?php echo oceanwp_icon( 'icon_handbag', false ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
				<span class="wcmenucart-details count"><?php echo (int) $count; ?></span>
			</a>
			<?php
			/**
			 * OceanWP's own `get_cart_icon()` (drop_down style) renders this
			 * same wrapper around `the_widget( 'WC_Widget_Cart', ... )` — its
			 * `woo-mini-cart.css` hover rule
			 * (`.wcmenucart-toggle-drop_down:hover .current-shop-items-dropdown`)
			 * is what actually shows/hides it, so matching this exact class
			 * structure is what makes the dropdown appear on hover for free.
			 * The inner `.widget_shopping_cart_content` placeholder starts
			 * empty and is filled by assets/js/mini-cart.js on page load,
			 * same mechanism WooCommerce's own cart-fragments.js would have
			 * used — see class-mini-cart-widget.php's docblock.
			 *
			 * The extra `.widget_shopping_cart` wrapper around that placeholder
			 * is NOT decorative — `the_widget( 'WC_Widget_Cart', ... )`'s
			 * default `before_widget` template is `<div class="widget %s">`
			 * with `%s` substituted from `WC_Widget_Cart::$widget_cssclass`
			 * ('woocommerce widget_shopping_cart'), so the real widget always
			 * has this as an ancestor. Almost every row-layout rule in
			 * woo-mini-cart.css is scoped as `.widget_shopping_cart ul.cart_list
			 * li .owp-grid-wrap ...` — without this exact ancestor the
			 * selectors simply never match (found 2026-08-20: thumbnail/title
			 * rendered full-width and stacked instead of a 25/75 side-by-side
			 * row, because `.owp-grid-wrap{display:flex}` never applied).
			 */
			?>
			<div class="current-shop-items-dropdown owp-mini-cart clr">
				<div class="current-shop-items-inner clr">
					<div class="widget woocommerce widget_shopping_cart">
						<div class="widget_shopping_cart_content"></div>
					</div>
				</div>
			</div>
		</li>
		<?php
		return trim( (string) ob_get_clean() );
	}

	/**
	 * Sum of line-item quantities in the visitor's Medusa cart, without
	 * ever creating a cart just to check it.
	 */
	private function get_cart_count(): int {
		$cart_id = $_COOKIE[ Neverland_Cart_Controller::COOKIE_NAME ] ?? '';
		if ( ! $cart_id ) {
			return 0;
		}

		$client = new Neverland_Medusa_Client();
		$result = $client->get_cart( sanitize_text_field( $cart_id ) );

		if ( ! empty( $result['error'] ) || empty( $result['cart']['items'] ) ) {
			return 0;
		}

		$count = 0;
		foreach ( $result['cart']['items'] as $item ) {
			$count += (int) ( $item['quantity'] ?? 0 );
		}

		return $count;
	}

	/**
	 * Settings-driven cart page URL, matching the pattern already used by
	 * [medusa_cart]'s `checkout_url` attribute — falls back to the same
	 * `/cart/` default other parts of this plugin assume.
	 */
	private function get_cart_page_url(): string {
		$settings = get_option( 'neverland_medusa_settings', array() );
		return ! empty( $settings['cart_url'] ) ? $settings['cart_url'] : home_url( '/cart/' );
	}
}
