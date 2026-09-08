<?php
/**
 * Plugin Name:       Neverland Medusa Bridge
 * Plugin URI:        https://neverland-shop.com
 * Description:       Medusa commerce bridge for WordPress, OceanWP, and Elementor. Provides product templates, cart, guest and member checkout, Medusa-backed customer accounts, order history, and ECPay payment handoff without WooCommerce.
 * Version:           1.0.0
 * Requires PHP:      7.4
 * Author:            Neverland
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       neverland-medusa
 *
 * Customer authentication uses a WordPress BFF session backed by Medusa
 * Auth. Guests can still check out without registering. ECPay payment
 * sessions are created by the Medusa payment provider and completed by its
 * signed server-to-server callback.
 *
 * NOTE: Phase 3 added a Category filter control to the "Medusa Product
 * Grid" widget (backward compatible — unset means "show all", same as
 * before) and a new "Medusa Single Product" widget with per-option variant
 * selection and add-to-cart, reusing the Phase 2 admin-post.php flow. See
 * includes/class-elementor-widget.php and
 * includes/class-single-product-widget.php.
 *
 * 2026-08-26: added "Cart Drawer" and "Member Popup" Elementor widgets
 * (includes/class-cart-drawer-widget.php, class-member-popup-widget.php) —
 * click-triggered slide panels reusing the existing mini-cart AJAX endpoint
 * and member login/register admin-post.php actions unchanged, just with a
 * different trigger/container. Intended for a site-wide Elementor "Header"
 * template (an elementor_library post, not a file — see
 * docs/FRAGILE_DEPENDENCIES.md section 六 for what that means for backups/
 * host migrations) that takes over OceanWP's native header via its built-in
 * Elementor Theme Builder support, with automatic fallback to the original
 * header if that template is unpublished or missing.
 *
 * 2026-09-07: added guest order claiming — a logged-in member can attach a
 * past guest order (identified by its order_code + checkout email, see
 * class-order-history-shortcode.php's claim form) to their account via
 * Medusa's built-in order-transfer workflow. See
 * includes/class-order-transfer-shortcode.php for the guest-facing
 * confirmation landing page ([medusa_accept_order_transfer], requires a
 * manually-created /accept-order-transfer/ page — not created by this
 * plugin, same as /reset-password/ and /verify-email/).
 *
 * 2026-09-07: fixed a bug where a member session whose Medusa customer
 * record had been deleted (a validly-signed token, but
 * GET /store/customers/me / POST /store/carts/:id/customer returning 404)
 * blocked every cart operation — including removing a line item — because
 * only HTTP 401 was treated as "session invalid, degrade to guest". See
 * class-cart-controller.php::maybe_attach_member() for the full story.
 *
 * 2026-09-08: added an out-of-stock policy the storefront never had before —
 * a variant whose Store API `inventory_quantity` is missing (inventory
 * tracking was never turned on for it) or is <= 0 is now treated as sold
 * out everywhere (grid cards, single-product page, quick view), disabling
 * add-to-cart instead of silently letting a visitor add something Medusa's
 * own cart API would only reject for variants that DO have tracking turned
 * on. See includes/functions.php's neverland_medusa_is_variant_sold_out()/
 * neverland_medusa_is_product_sold_out() for the policy itself.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // Exit if accessed directly.
}

define( 'NEVERLAND_MEDUSA_VERSION', '1.0.26' );
define( 'NEVERLAND_MEDUSA_PATH', plugin_dir_path( __FILE__ ) );
define( 'NEVERLAND_MEDUSA_URL', plugin_dir_url( __FILE__ ) );

require_once NEVERLAND_MEDUSA_PATH . 'includes/functions.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-medusa-client.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/functions-cart-tracker-bridge.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-settings-page.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-checkout-fields.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-checkout-field-renderer.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-checkout-assets.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-cart-controller.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-cart-shortcodes.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-mini-cart-widget.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-member-session.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-member-controller.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-oceanwp-cart-icon.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-order-history-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-order-transfer-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-search-shortcode.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-rewrite-routes.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-current-product.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-oceanwp-product-layout.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-quick-view.php';
require_once NEVERLAND_MEDUSA_PATH . 'includes/class-cache-flush-endpoint.php';

/**
 * Bootstrap the settings page, Phase 1 shortcode, and the Phase 2 cart
 * controller + cart/checkout shortcodes. None of these depend on
 * Elementor being active, so they are wired up unconditionally.
 */
function neverland_medusa_bootstrap() {
	// WooCommerce 的 wc_template_redirect()（includes/wc-template-functions.php）
	// 在結帳頁偵測到「WooCommerce 自己的購物車」是空的，就會把訪客導回
	// /cart/，不會先讓頁面內容渲染。橋接期間所有真實的購物車活動都發生在
	// Medusa，WooCommerce 自己的購物車永遠是空的——不停用這個 filter，
	// 訪客一進 /checkout/（已經換成 [medusa_checkout] 短代碼）就會被導回
	// /cart/，看不到我們的結帳頁。這是 WooCommerce 官方提供的關閉點，
	// 不用改核心檔案。
	add_filter( 'woocommerce_checkout_redirect_empty_cart', '__return_false' );

	new Neverland_Medusa_Settings_Page();
	new Neverland_Medusa_Shortcode();

	$cart_controller = new Neverland_Cart_Controller();
	new Neverland_Cart_Shortcodes( $cart_controller );
	new Neverland_Mini_Cart_Widget();

	// 結帳版面沿用 WooCommerce 的 class 以相容 OceanWP 模板；這個類別
	// 負責在 WooCommerce 停用後接手載入佈景的 woo 樣式，避免版面裸奔。
	new Neverland_Checkout_Assets();
	new Neverland_Medusa_Member_Controller();

	new Neverland_OceanWP_Cart_Icon();
	new Neverland_Order_History_Shortcode();
	new Neverland_Medusa_Order_Transfer_Shortcode();
	new Neverland_Search_Shortcode();
	new Neverland_Rewrite_Routes();
	new Neverland_Medusa_OceanWP_Product_Layout();
	new Neverland_Medusa_Quick_View();
	new Neverland_Medusa_Cache_Flush_Endpoint();
}
add_action( 'plugins_loaded', 'neverland_medusa_bootstrap' );

/**
 * Make clean product/category URLs available immediately after activation.
 * New Medusa products do not need a new WordPress page or another flush;
 * every handle is matched by the same generic rule.
 */
function neverland_medusa_activate() {
	$routes = new Neverland_Rewrite_Routes();
	$routes->add_rewrite_rules();
	flush_rewrite_rules();
}
register_activation_hook( __FILE__, 'neverland_medusa_activate' );

function neverland_medusa_deactivate() {
	flush_rewrite_rules();
}
register_deactivation_hook( __FILE__, 'neverland_medusa_deactivate' );

/**
 * Register the Elementor widgets ("Medusa Product Grid" and, since Phase 3,
 * "Medusa Single Product"), but only if Elementor is active. Guarding on
 * class_exists() prevents a fatal error when this plugin is activated
 * without Elementor present.
 *
 * @param \Elementor\Widgets_Manager $widgets_manager
 */
function neverland_medusa_register_elementor_widget( $widgets_manager ) {
	if ( ! class_exists( '\Elementor\Widget_Base' ) ) {
		return;
	}

	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-elementor-widget.php';
	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-single-product-widget.php';
	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-product-component-widgets.php';
	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-cart-drawer-widget.php';
	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-member-popup-widget.php';

	$widgets_manager->register( new \Neverland_Medusa_Product_Grid_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Single_Product_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Title_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Navigation_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Gallery_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Price_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Purchase_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Meta_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Product_Tabs_Widget() );
	$widgets_manager->register( new \Neverland_Medusa_Related_Products_Widget() );
	$widgets_manager->register( new \Neverland_Cart_Drawer_Widget() );
	$widgets_manager->register( new \Neverland_Member_Popup_Widget() );
}
add_action( 'elementor/widgets/register', 'neverland_medusa_register_elementor_widget' );

/**
 * Register the Phase 7C "Medusa Product" dynamic tag group (Title,
 * Description, Price, Thumbnail), guarded the same way as the widgets
 * above — only if Elementor is active.
 *
 * @param \Elementor\Core\DynamicTags\Manager $manager
 */
function neverland_medusa_register_elementor_dynamic_tags( $manager ) {
	if ( ! class_exists( '\Elementor\Core\DynamicTags\Tag' ) ) {
		return;
	}

	require_once NEVERLAND_MEDUSA_PATH . 'includes/class-elementor-dynamic-tags.php';

	neverland_medusa_register_dynamic_tags( $manager );
}
add_action( 'elementor/dynamic_tags/register', 'neverland_medusa_register_elementor_dynamic_tags' );
