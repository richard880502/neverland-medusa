<?php
/**
 * Elementor "Cart Drawer" widget.
 *
 * Renders a click-triggered cart icon (badge count, same source as
 * Neverland_OceanWP_Cart_Icon::get_cart_count()) plus a hidden full-height
 * slide-in panel. Reuses the existing Neverland_Mini_Cart_Widget AJAX
 * endpoint and templates/partials/mini-cart-content.php unchanged — this
 * widget only changes how that content is triggered and displayed (click +
 * slide panel instead of hover + small dropdown), see
 * assets/js/cart-drawer.js and assets/js/panel-toggle.js.
 *
 * Intended for the new Elementor Header template — independent of
 * Neverland_OceanWP_Cart_Icon's `wp_nav_menu_items` injection, which stays
 * untouched as the fallback header's own cart icon (Elementor's Nav Menu
 * widget doesn't call wp_nav_menu(), so that filter never fires inside an
 * Elementor-rendered menu — no risk of the icon appearing twice).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Cart_Drawer_Widget extends \Elementor\Widget_Base {

	public function get_name() {
		return 'neverland_cart_drawer';
	}

	public function get_title() {
		return __( 'Cart Drawer', 'neverland-medusa' );
	}

	public function get_icon() {
		return 'eicon-cart-medium';
	}

	public function get_categories() {
		return array( 'general' );
	}

	public function get_keywords() {
		return array( 'medusa', 'cart', 'drawer', 'neverland' );
	}

	protected function register_controls() {}

	protected function render() {
		wp_enqueue_style( 'neverland-medusa-widget' );
		wp_enqueue_style(
			'neverland-medusa-panel-drawer',
			NEVERLAND_MEDUSA_URL . 'assets/css/panel-drawer.css',
			array(),
			(string) filemtime( NEVERLAND_MEDUSA_PATH . 'assets/css/panel-drawer.css' )
		);

		wp_enqueue_script(
			'neverland-medusa-panel-toggle',
			NEVERLAND_MEDUSA_URL . 'assets/js/panel-toggle.js',
			array(),
			(string) filemtime( NEVERLAND_MEDUSA_PATH . 'assets/js/panel-toggle.js' ),
			true
		);

		wp_enqueue_script(
			'neverland-medusa-cart-drawer',
			NEVERLAND_MEDUSA_URL . 'assets/js/cart-drawer.js',
			array( 'neverland-medusa-panel-toggle' ),
			NEVERLAND_MEDUSA_VERSION,
			true
		);

		wp_localize_script(
			'neverland-medusa-cart-drawer',
			'nvmdCartDrawer',
			array(
				'endpoint' => admin_url( 'admin-post.php?action=' . Neverland_Mini_Cart_Widget::ENDPOINT_ACTION ),
			)
		);

		$cart_count = $this->get_cart_count();

		include NEVERLAND_MEDUSA_PATH . 'templates/partials/cart-drawer-panel.php';
	}

	/**
	 * Same "sum of line-item quantities" logic as
	 * Neverland_OceanWP_Cart_Icon::get_cart_count() — duplicated rather than
	 * shared, matching this codebase's existing precedent (see that class's
	 * docblock and Neverland_Mini_Cart_Widget::get_page_url()): a
	 * three-line helper isn't worth a cross-class dependency.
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
}
