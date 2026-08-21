<?php
/**
 * Header mini-cart dropdown, backed by the Medusa cart.
 *
 * OceanWP's header always renders WooCommerce's own cart widget
 * (`the_widget( 'WC_Widget_Cart', 'title=' )`, twice — desktop + mobile
 * menu, see oceanwp/inc/woocommerce/woocommerce-config.php). That widget's
 * `widget()` method (woocommerce/includes/widgets/class-wc-widget-cart.php)
 * only ever echoes an empty placeholder:
 *
 *   echo '<div class="widget_shopping_cart_content"></div>';
 *   // Insert cart widget placeholder - code in woocommerce.js will
 *   // update this on page load.
 *
 * i.e. WooCommerce never renders the dropdown's real content server-side
 * at all — it is 100% populated client-side by `wc-cart-fragments.js`
 * calling `wc-ajax=get_refreshed_fragments`, which reads `WC()->cart`.
 * `Neverland_OceanWP_Cart_Icon` deliberately dequeues that script
 * site-wide, because `WC()->cart` is permanently empty during the bridge
 * period (real cart activity happens in Medusa) — so the placeholder was
 * simply never filled in, on every page, since that fix shipped. This
 * class is the direct replacement: the same "fetch fragment HTML after
 * page load" mechanism, sourced from the Medusa cart instead of WC's.
 *
 * The returned HTML deliberately matches WooCommerce's own
 * `cart/mini-cart.php` output (see templates/partials/mini-cart-content.php)
 * so OceanWP's existing `.widget_shopping_cart` CSS applies for free — the
 * same reuse-WC-classes trick already used by the cart/checkout templates.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Mini_Cart_Widget {

	const ENDPOINT_ACTION = 'nvmd_mini_cart';

	/** @var Neverland_Medusa_Client */
	protected $client;

	public function __construct() {
		$this->client = new Neverland_Medusa_Client();

		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_assets' ) );

		// Read-only lookup by the visitor's own cart cookie — no nonce
		// needed, same justification as
		// Neverland_OceanWP_Cart_Icon::get_cart_count(): this never
		// mutates anything, so there is nothing a forged request could do.
		add_action( 'admin_post_' . self::ENDPOINT_ACTION, array( $this, 'render_endpoint' ) );
		add_action( 'admin_post_nopriv_' . self::ENDPOINT_ACTION, array( $this, 'render_endpoint' ) );
	}

	/**
	 * Enqueued site-wide, not just on commerce pages — the header (and its
	 * mini-cart widget instances) appears on every page.
	 *
	 * `widget.css` (the `.neverland-medusa-cart__remove` styling and the
	 * mini-cart button fix below it) is otherwise only enqueued by
	 * Neverland_Cart_Shortcodes::render_cart()/render_checkout(), i.e. only
	 * on pages that actually contain the `[medusa_cart]`/`[medusa_checkout]`
	 * shortcode — everywhere else (the homepage, product pages, etc.) it
	 * never loaded, so the mini-cart dropdown rendered unstyled there. Call
	 * wp_enqueue_style() directly with the full args here too so this
	 * doesn't depend on that other class's hook having already registered
	 * the handle first.
	 */
	public function enqueue_assets() {
		/**
		 * OceanWP's own `woo-mini-cart.min.css` (handle `oceanwp-woo-mini-cart`)
		 * carries the dropdown's positioning/box-shadow/hover-reveal rules —
		 * it's a separate file from the general `woo/woocommerce.min.css`
		 * `Neverland_Checkout_Assets` already takes over, and the theme only
		 * enqueues it itself while `OCEANWP_WOOCOMMERCE_ACTIVE`. Loaded here
		 * (not gated to commerce pages like the checkout compat styles) since
		 * the header — and this dropdown — appears on every page.
		 */
		$theme_style = $this->locate_theme_mini_cart_style();
		if ( $theme_style ) {
			wp_enqueue_style( 'neverland-medusa-theme-woo-mini-cart', $theme_style, array(), NEVERLAND_MEDUSA_VERSION );
		}

		wp_enqueue_style(
			'neverland-medusa-widget',
			NEVERLAND_MEDUSA_URL . 'assets/css/widget.css',
			array(),
			NEVERLAND_MEDUSA_VERSION
		);

		wp_enqueue_script(
			'neverland-medusa-mini-cart',
			NEVERLAND_MEDUSA_URL . 'assets/js/mini-cart.js',
			array(),
			NEVERLAND_MEDUSA_VERSION,
			true
		);

		wp_localize_script(
			'neverland-medusa-mini-cart',
			'nvmdMiniCart',
			array(
				'endpoint' => admin_url( 'admin-post.php?action=' . self::ENDPOINT_ACTION ),
			)
		);
	}

	/**
	 * Same "child theme first, then parent, min then non-min" lookup
	 * `Neverland_Checkout_Assets::locate_theme_style()` already uses for the
	 * general woo stylesheet — duplicated rather than shared since it's a
	 * different two-line candidate list, not worth a cross-class dependency.
	 *
	 * @return string Empty string if the theme doesn't ship this file.
	 */
	private function locate_theme_mini_cart_style(): string {
		$candidates = array( 'assets/css/woo/woo-mini-cart.min.css', 'assets/css/woo/woo-mini-cart.css' );

		foreach ( $candidates as $relative ) {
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

	public function render_endpoint() {
		// 這是帶購物車即時內容的個人化回應，不能被瀏覽器或任何中間層快取
		// ——沒有這行，瀏覽器可能沿用同一支 GET 網址之前抓到的舊回應
		// （包含舊的 nonce/隱藏欄位),導致表單送出後行為對不上目前的程式碼。
		nocache_headers();

		$cart_id = isset( $_COOKIE[ Neverland_Cart_Controller::COOKIE_NAME ] )
			? sanitize_text_field( wp_unslash( $_COOKIE[ Neverland_Cart_Controller::COOKIE_NAME ] ) )
			: '';

		// get_cart() 回傳的是 ['cart' => [...]]，不是直接把 cart 物件攤平回來
		// ——跟 Neverland_OceanWP_Cart_Icon::get_cart_count() 讀的是同一層。
		$result = $cart_id ? $this->client->get_cart( $cart_id ) : array( 'error' => true );
		$cart   = ! empty( $result['error'] ) ? $result : ( $result['cart'] ?? array( 'error' => true ) );

		$cart_url     = $this->get_page_url( 'cart_url', '/cart/' );
		$checkout_url = $this->get_page_url( 'checkout_url', '/checkout/' );
		$shop_url     = $this->get_page_url( 'shop_url', '/shop/' );

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/partials/mini-cart-content.php';
		$html = ob_get_clean();

		wp_send_json( array( 'html' => $html ) );
	}

	/**
	 * Same settings-driven URL pattern already used by
	 * Neverland_OceanWP_Cart_Icon::get_cart_page_url().
	 */
	private function get_page_url( string $key, string $default_path ): string {
		$settings = get_option( 'neverland_medusa_settings', array() );
		return ! empty( $settings[ $key ] ) ? $settings[ $key ] : home_url( $default_path );
	}
}
