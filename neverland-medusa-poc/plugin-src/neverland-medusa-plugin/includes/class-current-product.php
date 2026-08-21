<?php
/**
 * Phase 7C: a small static holder for "the Medusa product currently being
 * displayed on this page load".
 *
 * Elementor Dynamic Tags render standalone — a Heading widget's dynamic tag
 * has no idea it's sitting on the same page as our "Medusa Single Product"
 * widget. The holder lazily resolves the current `/product/{handle}/` route,
 * so any Heading/Image/Text widget bound to a "Medusa Product ..." dynamic
 * tag works regardless of where it sits in the Elementor element tree.
 *
 * Deliberately request-scoped only (a plain static, no persistence) —
 * there is exactly one "current product" per page load, resolved once by
 * the single-product widget from the `/product/{handle}/` route.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Current_Product {

	/**
	 * @var array|null
	 */
	private static $product = null;

	/**
	 * @param array|null $product A Medusa Store API product array, or null.
	 */
	public static function set( $product ) {
		self::$product = is_array( $product ) ? $product : null;
	}

	/**
	 * @return array|null
	 */
	public static function get() {
		if ( null !== self::$product ) {
			return self::$product;
		}

		$route_handle = get_query_var( Neverland_Rewrite_Routes::PRODUCT_QUERY_VAR );
		if ( empty( $route_handle ) ) {
			return null;
		}

		$handle  = sanitize_text_field( rawurldecode( $route_handle ) );
		$client  = new Neverland_Medusa_Client();
		$product = $client->get_product_by_handle( $handle );

		if ( is_array( $product ) && empty( $product['error'] ) && ! empty( $product['id'] ) ) {
			self::$product = $product;
		}

		return self::$product;
	}
}
