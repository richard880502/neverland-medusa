<?php
/**
 * Quick View — modeled directly on OceanWP/WooCommerce's own implementation
 * (`themes/oceanwp/inc/woocommerce/woocommerce-config.php` +
 * `themes/oceanwp/woocommerce/quick-view*.php`), since that's the UX
 * production already trained customers on before WooCommerce was removed.
 *
 * Same mechanism as the original: a small trigger link on each product card
 * (`.owp-quick-view`) posts to admin-ajax.php, the response's HTML is
 * injected into a single modal shell printed once in `wp_footer`
 * (`#owp-qv-wrap`), and the modal is shown/hidden with a CSS class.
 *
 * What's reused vs. rebuilt, and why:
 * - The **modal shell** (backdrop, centering trick, fade-in transition,
 *   close button, `#owp-qv-wrap`/`.owp-qv-overlay`/`.owp-qv-content-inner`
 *   class names) is the theme's own `woo-quick-view.min.css`, enqueued
 *   unchanged (see `neverland_medusa_enqueue_oceanwp_styles()`) — this is
 *   generic modal chrome, not tied to WooCommerce data, so borrowing it is
 *   the same "reuse the theme's CSS for free" pattern used everywhere else
 *   in this plugin.
 * - The **trigger button lookup key is a Medusa product *handle*, not a WP
 *   post ID** — WooCommerce's version does `wp( 'p=' . $product_id .
 *   '&post_type=product' )` to load a `WP_Post`; Medusa products aren't WP
 *   posts, so this looks the handle up via the Store API client instead.
 * - The **modal content** is NOT WooCommerce's `owp-single-product.php`
 *   (that calls `wc_get_template()`/WC template hooks that no longer exist
 *   here). It's `templates/single-product-widget.php` — the exact same
 *   template the real `/product/{handle}/` page already uses — included
 *   with `$nvmd_quick_view_mode = true` so it skips the prev/next
 *   navigation, description/info tabs, and related-products sections that
 *   WooCommerce's own quick view also leaves out (it only shows the
 *   gallery + summary "buy box", matching `woocommerce_single_product_summary`'s
 *   scope, not the full single-product page). This means the modal always
 *   stays in sync with the real product page's markup/variant-swap JS —
 *   zero duplicated rendering logic.
 * - The JS (`assets/js/quick-view.js`) is a small vanilla reimplementation,
 *   not OceanWP's own `woo-quick-view.min.js` — that file posts
 *   WooCommerce's specific `action=oceanwp_product_quick_view` + numeric
 *   `product_id` and depends on a bundled jQuery-era helper library. Same
 *   open/close class names and click targets, different payload/action.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Quick_View {

	const AJAX_ACTION  = 'nvmd_quick_view';
	const NONCE_ACTION = 'nvmd_quick_view';

	public function __construct() {
		add_action( 'wp_ajax_' . self::AJAX_ACTION, array( $this, 'handle_ajax' ) );
		add_action( 'wp_ajax_nopriv_' . self::AJAX_ACTION, array( $this, 'handle_ajax' ) );
		add_action( 'wp_footer', array( $this, 'render_modal_shell' ) );
	}

	/**
	 * The modal shell, printed once per page — same structure as OceanWP's
	 * `woocommerce/quick-view.php`, minus the WooCommerce-specific
	 * `woocommerce single-product` classes on the content container (this
	 * plugin's own `nvmd-product-single` markup supplies its own styling
	 * hook instead).
	 */
	public function render_modal_shell() {
		?>
		<div id="owp-qv-wrap">
			<div class="owp-qv-container">
				<div class="owp-qv-content-wrap">
					<div class="owp-qv-content-inner">
						<a href="#" class="owp-qv-close" aria-label="<?php esc_attr_e( '關閉快速預覽', 'neverland-medusa' ); ?>">&times;</a>
						<div id="owp-qv-content"></div>
					</div>
				</div>
			</div>
			<div class="owp-qv-overlay"></div>
		</div>
		<?php
	}

	/**
	 * AJAX handler. Renders the exact same template the real product page
	 * uses (see class docblock), just with the quick-view flag set so it
	 * omits sections that don't belong in a compact modal.
	 */
	public function handle_ajax() {
		check_ajax_referer( self::NONCE_ACTION, 'nonce' );

		$handle = isset( $_POST['product_handle'] ) ? sanitize_title( wp_unslash( $_POST['product_handle'] ) ) : '';

		if ( '' === $handle ) {
			wp_send_json_error( array( 'message' => __( 'Missing product handle.', 'neverland-medusa' ) ), 400 );
		}

		$client  = new Neverland_Medusa_Client();
		$product = $client->get_product_by_handle( $handle );

		if ( empty( $product ) || ! is_array( $product ) || ! empty( $product['error'] ) ) {
			wp_send_json_error( array( 'message' => __( 'Product not found.', 'neverland-medusa' ) ), 404 );
		}

		// Consumed directly by templates/single-product-widget.php — see its
		// own docblock for the full variable contract. Nav/tabs/related are
		// deliberately left unset (the template treats a missing
		// $product_neighbors/$related_products the same as empty, guarded by
		// $nvmd_quick_view_mode either way).
		$nvmd_quick_view_mode = true;

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/single-product-widget.php';
		$output = ob_get_clean();

		wp_send_json_success( array( 'output' => $output ) );
	}
}
