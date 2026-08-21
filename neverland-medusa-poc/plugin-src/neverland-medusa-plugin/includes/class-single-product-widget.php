<?php
/**
 * Elementor "Medusa Single Product" widget.
 *
 * Phase 3. Full single-product display for Elementor-built product detail
 * pages: image, title, description, price, a variant/option selector (e.g.
 * a Size dropdown, when the product has one), and an "Add to cart" form.
 *
 * The add-to-cart form reuses the exact same admin-post.php flow already
 * built in Phase 2 (Neverland_Cart_Controller::handle_add_to_cart(), the
 * same nonce/field names templates/product-grid.php already posts to) — it
 * just lets the visitor pick a variant first instead of always using the
 * product's first variant.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Single_Product_Widget extends \Elementor\Widget_Base {

	public function get_name() {
		return 'neverland_medusa_single_product';
	}

	public function get_title() {
		return __( 'Medusa Single Product', 'neverland-medusa' );
	}

	public function get_icon() {
		return 'eicon-single-product';
	}

	public function get_categories() {
		return array( 'general' );
	}

	public function get_keywords() {
		return array( 'medusa', 'product', 'single', 'variant', 'cart', 'neverland' );
	}

	protected function register_controls() {
		$this->start_controls_section(
			'content_section',
			array(
				'label' => __( 'Content', 'neverland-medusa' ),
				'tab'   => \Elementor\Controls_Manager::TAB_CONTENT,
			)
		);

		$this->add_control(
			'product_handle',
			array(
				'label'       => __( 'Product', 'neverland-medusa' ),
				'type'        => \Elementor\Controls_Manager::SELECT2,
				'label_block' => true,
				'options'     => $this->get_product_options(),
				'default'     => '',
				'description' => __( 'Pick the Medusa product to display. This list is fetched live from the Medusa Store API (by product handle).', 'neverland-medusa' ),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * Build the ['' => 'Select a product', <handle> => <title>, ...]
	 * options array for the Product SELECT2 control, by calling the Medusa
	 * Store API. Called from register_controls(), so this runs whenever the
	 * Elementor editor loads this widget's settings panel;
	 * Neverland_Medusa_Client caches the underlying request in a transient
	 * (same TTL as the product grid widget), so this is not a live network
	 * call on every panel open.
	 *
	 * @return array
	 */
	private function get_product_options() {
		$options = array(
			'' => __( '— Select a product —', 'neverland-medusa' ),
		);

		$client = new Neverland_Medusa_Client();
		$result = $client->get_products( array( 'limit' => 100 ) );

		if ( empty( $result['error'] ) && ! empty( $result['products'] ) && is_array( $result['products'] ) ) {
			foreach ( $result['products'] as $product ) {
				if ( ! empty( $product['handle'] ) ) {
					$title                       = $product['title'] ?? $product['handle'];
					$options[ $product['handle'] ] = $title;
				}
			}
		}

		return $options;
	}

	protected function render() {
		$settings = $this->get_settings_for_display();

		// The `/product/{handle}/` route (Neverland_Rewrite_Routes) sets this
		// query var, overriding the widget's fixed setting, so a single page
		// using this widget can act as a reusable "product detail" template
		// for any product (used as the "選擇規格" / "Select Options" link
		// target from the product grid), instead of needing one Elementor
		// page built per product.
		$route_handle = get_query_var( Neverland_Rewrite_Routes::PRODUCT_QUERY_VAR );
		if ( ! empty( $route_handle ) ) {
			// See the matching comment in class-elementor-widget.php — the
			// rewrite capture is still percent-encoded and needs decoding
			// before use, even though today's product handles happen to be
			// plain ASCII (this future-proofs against that changing).
			$handle = sanitize_text_field( rawurldecode( $route_handle ) );
		} else {
			$handle = isset( $settings['product_handle'] ) ? sanitize_title( $settings['product_handle'] ) : '';
		}

		wp_enqueue_style(
			'neverland-medusa-widget',
			NEVERLAND_MEDUSA_URL . 'assets/css/widget.css',
			array(),
			NEVERLAND_MEDUSA_VERSION
		);
		neverland_medusa_enqueue_oceanwp_styles();

		wp_enqueue_script(
			'neverland-medusa-single-product',
			NEVERLAND_MEDUSA_URL . 'assets/js/single-product.js',
			array(),
			NEVERLAND_MEDUSA_VERSION,
			true
		);

		$product          = null;
		$related_products = array();
		$product_neighbors = array( 'previous' => null, 'next' => null );

		if ( '' !== $handle ) {
			$client  = new Neverland_Medusa_Client();
			$product = $client->get_product_by_handle( $handle );

			if ( is_array( $product ) && empty( $product['error'] ) && ! empty( $product['id'] ) ) {
				$related_products = $client->get_related_products( $product['id'] );
				$product_neighbors = $this->get_product_neighbors( $client, $product );
			}
		}

		// Cache the resolved record for the rest of this request. Dynamic tags
		// can also resolve it lazily from the route when they render first.
		Neverland_Medusa_Current_Product::set( is_array( $product ) && empty( $product['error'] ) ? $product : null );

		include NEVERLAND_MEDUSA_PATH . 'templates/single-product-widget.php';
	}

	/**
	 * Finds adjacent products in the first specific Medusa category. This is
	 * the Medusa equivalent of OceanWP's WooCommerce previous/next product
	 * navigation and stays entirely data-driven for new products.
	 */
	private function get_product_neighbors( Neverland_Medusa_Client $client, array $product ): array {
		$categories = $product['categories'] ?? array();
		$category_id = null;
		foreach ( $categories as $category ) {
			if ( 'neverland' !== strtolower( $category['handle'] ?? '' ) ) {
				$category_id = $category['id'] ?? null;
				break;
			}
		}
		if ( ! $category_id && ! empty( $categories[0]['id'] ) ) {
			$category_id = $categories[0]['id'];
		}
		if ( ! $category_id ) {
			return array( 'previous' => null, 'next' => null );
		}

		$result = $client->get_products( array( 'category_id' => $category_id, 'limit' => 100, 'order' => '-created_at' ) );
		$products = $result['products'] ?? array();
		$current_index = null;
		foreach ( $products as $index => $candidate ) {
			if ( ( $candidate['id'] ?? '' ) === ( $product['id'] ?? '' ) ) {
				$current_index = $index;
				break;
			}
		}
		if ( null === $current_index ) {
			return array( 'previous' => null, 'next' => null );
		}

		return array(
			'previous' => $products[ $current_index + 1 ] ?? null,
			'next'     => $products[ $current_index - 1 ] ?? null,
		);
	}
}
