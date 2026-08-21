<?php
/**
 * Phase 7B: SEO-friendly routing — `/product/{handle}/` and
 * `/category/{handle}/` — replacing the `?p_handle=`/fixed-category-per-page
 * approach with real path segments.
 *
 * WordPress still resolves these to ordinary pages (`product`/`category`,
 * built once in Elementor with no fixed product/category selected — same
 * pattern the `/product/` page already used since Phase 4), it just also
 * captures the handle segment into a query var so the widgets on those
 * pages know which product/category to load.
 *
 * Direct cutover, no `?p_handle=` back-compat: this is a local sandbox
 * with no real traffic, so there is nothing to preserve.
 *
 * ## Why `/shop/` needs the same `'top'`-priority override
 *
 * WooCommerce registers the `product` post type with `has_archive` derived
 * from whatever page is configured as its "Shop" page — by default this
 * resolves to the slug `shop`, and that CPT-archive rewrite rule keeps
 * matching `/shop/` (`is_post_type_archive('product')`) even after
 * `woocommerce_shop_page_id` is cleared, because WooCommerce falls back to
 * the same default slug rather than actually removing the archive. Without
 * an explicit `'top'`-priority rule pointing `/shop/` at the real `shop`
 * page (built in Elementor with the Medusa Product Grid widget, matching
 * the /product/ and /category/ pattern above), visitors keep landing on
 * WooCommerce's own `archive-product.php` template with WooCommerce's
 * stale, disconnected product catalog instead of live Medusa data.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Rewrite_Routes {

	const PRODUCT_QUERY_VAR  = 'nvmd_product_handle';
	const CATEGORY_QUERY_VAR = 'nvmd_category_handle';

	public function __construct() {
		// Priority 20, after WooCommerce's own `init`-time post type
		// registration (WC_Post_types::register_post_types() runs at the
		// default priority): add_rewrite_rule(..., 'top') prepends each new
		// rule to the front of WP_Rewrite's extra_rules_top array, so
		// whichever 'top' rule is added *last* ends up matched *first*.
		// Registering at the default priority put this rule at position 22
		// in the final rules list while WooCommerce's own `shop/?$` rule
		// (from the product post type's has_archive registration) sat at
		// position 8 and won every time — verified directly against the
		// live, unserialized `rewrite_rules` option on staging, not guessed.
		add_action( 'init', array( $this, 'add_rewrite_rules' ), 20 );
		add_filter( 'query_vars', array( $this, 'add_query_vars' ) );
	}

	public function add_rewrite_rules() {
		add_rewrite_rule(
			'^shop/?$',
			'index.php?pagename=shop',
			'top'
		);

		add_rewrite_rule(
			'^product/([^/]+)/?$',
			'index.php?pagename=product&' . self::PRODUCT_QUERY_VAR . '=$matches[1]',
			'top'
		);

		add_rewrite_rule(
			'^category/([^/]+)/?$',
			'index.php?pagename=category&' . self::CATEGORY_QUERY_VAR . '=$matches[1]',
			'top'
		);
	}

	public function add_query_vars( $vars ) {
		$vars[] = self::PRODUCT_QUERY_VAR;
		$vars[] = self::CATEGORY_QUERY_VAR;
		return $vars;
	}
}
