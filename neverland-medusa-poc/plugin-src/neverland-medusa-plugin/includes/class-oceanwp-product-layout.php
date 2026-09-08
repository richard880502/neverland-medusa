<?php
/**
 * OceanWP layout adapter for Medusa single-product routes.
 *
 * WooCommerce normally tells OceanWP which sidebar/layout to use. When
 * WooCommerce is disabled our `/product/{handle}/` route is still an ordinary
 * WordPress page, so OceanWP falls back to that page's full-width setting.
 * This adapter restores the same left-sidebar shell without calling any
 * WooCommerce runtime functions.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_OceanWP_Product_Layout {

	public function __construct() {
		add_action( 'template_redirect', array( $this, 'redirect_legacy_category_links' ), 5 );
		add_action( 'widgets_init', array( $this, 'register_shop_sidebar' ), 20 );
		add_filter( 'ocean_post_layout_meta_value', array( $this, 'force_left_sidebar' ), 20 );
		add_filter( 'ocean_post_layout_class', array( $this, 'force_left_sidebar' ), 20 );
		add_filter( 'ocean_get_sidebar', array( $this, 'use_shop_sidebar' ), 20 );
		add_filter( 'ocean_sidebar_order', array( $this, 'use_content_sidebar_order' ), 20 );
		add_filter( 'body_class', array( $this, 'add_body_classes' ), 20 );
		add_filter( 'widget_display_callback', array( $this, 'hide_woocommerce_only_widgets' ), 20, 3 );
		add_action( 'ocean_after_sidebar_inner', array( $this, 'render_medusa_categories' ), 20 );
	}

	/**
	 * Re-register OceanWP's former WooCommerce sidebar so widget assignments
	 * restored from the original site remain available with WooCommerce off.
	 */
	public function register_shop_sidebar() {
		if ( is_registered_sidebar( 'woo_sidebar' ) ) {
			return;
		}

		register_sidebar(
			array(
				'name'          => __( 'Medusa Shop Sidebar', 'neverland-medusa' ),
				'id'            => 'woo_sidebar',
				'before_widget' => '<div id="%1$s" class="sidebar-box %2$s clr">',
				'after_widget'  => '</div>',
				'before_title'  => '<h4 class="widget-title">',
				'after_title'   => '</h4>',
			)
		);
	}

	public function force_left_sidebar( $layout ) {
		return $this->is_catalog_route() ? 'left-sidebar' : $layout;
	}

	public function use_shop_sidebar( $sidebar ) {
		return $this->is_catalog_route() ? 'woo_sidebar' : $sidebar;
	}

	public function use_content_sidebar_order( $order ) {
		return $this->is_catalog_route() ? 'content-sidebar' : $order;
	}

	public function add_body_classes( $classes ) {
		if ( $this->is_product_route() ) {
			$classes[] = 'nvmd-medusa-product';
			$classes[] = 'nvmd-oceanwp-product-layout';
		} elseif ( $this->is_category_route() || $this->is_shop_route() ) {
			$classes[] = 'nvmd-medusa-category';
			$classes[] = 'nvmd-oceanwp-category-layout';
		}

		return array_values( array_unique( $classes ) );
	}

	/**
	 * The restored sidebar contains a WooCommerce category block and a recently
	 * viewed-products widget. Neither can render without WooCommerce. Keep the
	 * original search widget, suppress only the unavailable commerce widgets,
	 * and replace the category block below with Store API data.
	 */
	public function hide_woocommerce_only_widgets( $instance, $widget, $args ) {
		if ( ! $this->is_catalog_route() ) {
			return $instance;
		}

		$widget_id = $args['widget_id'] ?? '';
		if ( in_array( $widget_id, array( 'block-10', 'block-12', 'block-13', 'block-14', 'woocommerce_recently_viewed_products-3' ), true ) ) {
			return false;
		}

		return $instance;
	}

	/**
	 * Render the category navigation from Medusa instead of the WooCommerce
	 * product-category block saved in the original sidebar.
	 */
	public function render_medusa_categories() {
		if ( ! $this->is_catalog_route() ) {
			return;
		}

		$client = new Neverland_Medusa_Client();
		$result = $client->get_categories( array( 'limit' => 100 ) );
		$categories = $result['product_categories'] ?? array();

		if ( empty( $categories ) || ! is_array( $categories ) ) {
			return;
		}
		$category_counts = $client->get_category_product_counts();
		?>
		<div class="sidebar-box nvmd-shop-sidebar-categories clr">
			<h4 class="widget-title"><?php esc_html_e( '精選商品', 'neverland-medusa' ); ?></h4>
			<ul class="nvmd-shop-sidebar-categories__list">
				<?php foreach ( $this->order_categories_like_storefront( $categories ) as $category ) : ?>
					<?php if ( empty( $category['handle'] ) || empty( $category['name'] ) ) { continue; } ?>
					<li class="<?php echo ! empty( $category['_nvmd_child'] ) ? 'nvmd-shop-sidebar-categories__child' : 'nvmd-shop-sidebar-categories__parent'; ?>">
						<a href="<?php echo esc_url( home_url( '/category/' . rawurlencode( $category['handle'] ) . '/' ) ); ?>">
							<?php echo esc_html( $category['name'] ); ?>
							<span class="nvmd-shop-sidebar-categories__count">(<?php echo (int) ( $category_counts[ $category['id'] ?? '' ] ?? 0 ); ?>)</span>
						</a>
					</li>
				<?php endforeach; ?>
			</ul>
		</div>
		<?php
	}

	private function order_categories_like_storefront( array $categories ) {
		$by_handle = array();
		foreach ( $categories as $category ) {
			if ( ! empty( $category['handle'] ) ) {
				$by_handle[ $category['handle'] ] = $category;
			}
		}

		// Match the former OceanWP/WooCommerce category block's visible order.
		// `select` is deliberately a single URL segment for the Medusa route.
		$groups = array(
			array( '期間sale', array() ),
			array( 'neverland', array( 'nl-bottoms', 'nl-outerwears', 'nl-top', 'nl-others', 'nl-accessory' ) ),
			array( 'select', array( 'shao', 'shao-bottoms' ) ),
			array( 'top', array() ),
			array( 'bottoms', array() ),
			array( 'accessory', array() ),
			array( 'others', array() ),
			array( 'outerwears', array() ),
		);
		$ordered = array();
		foreach ( $groups as $group ) {
			if ( isset( $by_handle[ $group[0] ] ) ) {
				$ordered[] = $by_handle[ $group[0] ];
				unset( $by_handle[ $group[0] ] );
			}
			foreach ( $group[1] as $child_handle ) {
				if ( isset( $by_handle[ $child_handle ] ) ) {
					$child = $by_handle[ $child_handle ];
					$child['_nvmd_child'] = true;
					$ordered[] = $child;
					unset( $by_handle[ $child_handle ] );
				}
			}
		}
		// Do not expose Medusa seed or intentionally empty categories. New
		// storefront categories get an explicit presentation position here when
		// their menu location is decided, as they did with WooCommerce.
		return $ordered;
	}

	/** Keep restored menu links on the canonical Medusa catalogue routes. */
	public function redirect_legacy_category_links() {
		if ( is_admin() ) {
			return;
		}
		$handle = rawurldecode( (string) get_query_var( Neverland_Rewrite_Routes::CATEGORY_QUERY_VAR ) );
		$targets = array( 'all' => '/shop/', 'select-選品品牌' => '/category/select/' );
		if ( ! isset( $targets[ $handle ] ) ) {
			return;
		}
		$args = array();
		foreach ( array( 'nvmd_page', 'nvmd_sort', 'nvmd_view' ) as $key ) {
			if ( isset( $_GET[ $key ] ) && is_scalar( $_GET[ $key ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only catalogue controls.
				$args[ $key ] = sanitize_text_field( wp_unslash( $_GET[ $key ] ) );
			}
		}
		wp_safe_redirect( add_query_arg( $args, home_url( $targets[ $handle ] ) ), 302 );
		exit;
	}

	private function is_product_route() {
		if ( is_admin() ) {
			return false;
		}

		return '' !== (string) get_query_var( Neverland_Rewrite_Routes::PRODUCT_QUERY_VAR );
	}

	private function is_category_route() {
		if ( is_admin() ) {
			return false;
		}

		return '' !== (string) get_query_var( Neverland_Rewrite_Routes::CATEGORY_QUERY_VAR );
	}

	private function is_shop_route() {
		return ! is_admin() && is_page( 'shop' );
	}

	private function is_catalog_route() {
		return $this->is_product_route() || $this->is_category_route() || $this->is_shop_route();
	}
}
