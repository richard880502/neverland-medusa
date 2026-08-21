<?php
/**
 * [medusa_product handle="..."] shortcode.
 *
 * Low-cost fallback way to verify Medusa data renders correctly on the
 * frontend without relying on the Elementor widget/editor.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Shortcode {

	public function __construct() {
		add_shortcode( 'medusa_product', array( $this, 'render' ) );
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
	 * @param array $atts Shortcode attributes.
	 * @return string
	 */
	public function render( $atts ) {
		$atts = shortcode_atts(
			array(
				'handle' => '',
			),
			$atts,
			'medusa_product'
		);

		wp_enqueue_style( 'neverland-medusa-widget' );
		neverland_medusa_enqueue_oceanwp_styles();

		$handle = sanitize_title( $atts['handle'] );

		if ( '' === $handle ) {
			return '<p class="neverland-medusa-error">' . esc_html__( 'Neverland Medusa: please specify a handle, e.g. [medusa_product handle="sweatshirt"].', 'neverland-medusa' ) . '</p>';
		}

		$client  = new Neverland_Medusa_Client();
		$product = $client->get_product_by_handle( $handle );

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/single-product.php';
		return ob_get_clean();
	}
}
