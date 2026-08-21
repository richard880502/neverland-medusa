<?php
/**
 * Phase 7C: Elementor Dynamic Tags for the Medusa product currently being
 * displayed (see Neverland_Medusa_Current_Product).
 *
 * This is what lets a designer drop a plain, native Elementor Heading /
 * Image / Text widget onto the product template and bind it to "Medusa
 * Product Title" / "Medusa Product Thumbnail" / etc., instead of only
 * having the one big "Medusa Single Product" widget as the sole way to
 * lay out a product page. Whether to actually rebuild the existing
 * product template that way is a separate design decision — this only
 * ships the capability.
 *
 * Built entirely on free Elementor's own dynamic-tags API
 * (\Elementor\Core\DynamicTags\{Tag,Data_Tag}, \Elementor\Modules\
 * DynamicTags\Module category constants) — no Elementor Pro dependency,
 * consistent with the rest of this plugin's widgets.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Register the "Medusa Product" dynamic tag group and its four tags.
 *
 * @param \Elementor\Core\DynamicTags\Manager $manager
 */
function neverland_medusa_register_dynamic_tags( $manager ) {
	if ( ! class_exists( '\Elementor\Core\DynamicTags\Tag' ) ) {
		return;
	}

	$manager->register_group(
		'neverland-medusa-product',
		array( 'title' => __( 'Medusa Product', 'neverland-medusa' ) )
	);

	$manager->register( new Neverland_Medusa_Tag_Product_Title() );
	$manager->register( new Neverland_Medusa_Tag_Product_Description() );
	$manager->register( new Neverland_Medusa_Tag_Product_Price() );
	$manager->register( new Neverland_Medusa_Tag_Product_Thumbnail() );
}

class Neverland_Medusa_Tag_Product_Title extends \Elementor\Core\DynamicTags\Tag {

	public function get_name() {
		return 'neverland-medusa-product-title';
	}

	public function get_title() {
		return __( 'Medusa Product Title', 'neverland-medusa' );
	}

	public function get_group() {
		return 'neverland-medusa-product';
	}

	public function get_categories() {
		return array( \Elementor\Modules\DynamicTags\Module::TEXT_CATEGORY );
	}

	public function render() {
		$product = Neverland_Medusa_Current_Product::get();
		echo esc_html( $product['title'] ?? '' );
	}
}

class Neverland_Medusa_Tag_Product_Description extends \Elementor\Core\DynamicTags\Tag {

	public function get_name() {
		return 'neverland-medusa-product-description';
	}

	public function get_title() {
		return __( 'Medusa Product Description', 'neverland-medusa' );
	}

	public function get_group() {
		return 'neverland-medusa-product';
	}

	public function get_categories() {
		return array( \Elementor\Modules\DynamicTags\Module::TEXT_CATEGORY );
	}

	public function render() {
		$product = Neverland_Medusa_Current_Product::get();
		echo esc_html( $product['description'] ?? '' );
	}
}

class Neverland_Medusa_Tag_Product_Price extends \Elementor\Core\DynamicTags\Tag {

	public function get_name() {
		return 'neverland-medusa-product-price';
	}

	public function get_title() {
		return __( 'Medusa Product Price', 'neverland-medusa' );
	}

	public function get_group() {
		return 'neverland-medusa-product';
	}

	public function get_categories() {
		// TEXT, not NUMBER — the value is a formatted currency string
		// (e.g. "NT$1,880" via neverland_medusa_format_price()), matching
		// how price is displayed everywhere else in this plugin, not a
		// raw number.
		return array( \Elementor\Modules\DynamicTags\Module::TEXT_CATEGORY );
	}

	public function render() {
		$product = Neverland_Medusa_Current_Product::get();
		$variant = $product['variants'][0] ?? null;
		$price   = $variant ? neverland_medusa_format_price( $variant ) : null;
		echo esc_html( $price ?? '' );
	}
}

class Neverland_Medusa_Tag_Product_Thumbnail extends \Elementor\Core\DynamicTags\Data_Tag {

	public function get_name() {
		return 'neverland-medusa-product-thumbnail';
	}

	public function get_title() {
		return __( 'Medusa Product Thumbnail', 'neverland-medusa' );
	}

	public function get_group() {
		return 'neverland-medusa-product';
	}

	public function get_categories() {
		return array(
			\Elementor\Modules\DynamicTags\Module::IMAGE_CATEGORY,
			\Elementor\Modules\DynamicTags\Module::MEDIA_CATEGORY,
		);
	}

	/**
	 * Elementor's Image control expects `['id' => <attachment id>, 'url' =>
	 * <src>]`. Medusa product images are external URLs with no
	 * corresponding WordPress attachment, so `id` is always 0 — the same
	 * shape Elementor itself uses for a plain "Custom URL" image (no
	 * media-library attachment behind it either).
	 *
	 * @param array $options
	 * @return array
	 */
	public function get_value( array $options = array() ) {
		$product = Neverland_Medusa_Current_Product::get();

		return array(
			'id'  => 0,
			'url' => $product['thumbnail'] ?? '',
		);
	}
}
