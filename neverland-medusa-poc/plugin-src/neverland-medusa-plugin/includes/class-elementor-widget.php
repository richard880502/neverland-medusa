<?php
/**
 * Elementor "Medusa Product Grid" widget.
 *
 * Read-only display of Medusa products inside the Elementor editor/frontend.
 * No cart/checkout/payment logic beyond the per-card "Add to cart" form
 * already added in Phase 2 (see templates/product-grid.php).
 *
 * Phase 3 adds an optional Category filter control so the grid can be
 * scoped to a single Medusa product category. Leaving it unset keeps the
 * original Phase 1 "show all/first N" behavior unchanged.
 *
 * Phase 4（2026-08-19）加了一個「精選/固定排序」開關（`is_curated`），給
 * 首頁「新品」這種強調區塊用。原本的排序（`nvmd_sort`）跟數量（`nvmd_view`)
 * 都是靠網址查詢參數驅動——這是給商店/分類「列表頁」用的，同一頁多個
 * 小工具實例會共用同一組網址參數，沒辦法讓某個實例固定顯示最新上架、
 * 同時其他地方還能讓使用者自由排序。開了這個開關後，這個實例改吃自己
 * 獨立的 Elementor 設定（`fixed_sort`），完全不理會網址參數，也不顯示
 * 排序下拉/數量切換 UI（那組 UI 是給「使用者可以自己調整」的列表頁用的，
 * 首頁強調區塊不需要）。預設關閉，不影響任何既有的商店/分類頁實例。
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Product_Grid_Widget extends \Elementor\Widget_Base {

	public function get_name() {
		return 'neverland_medusa_grid';
	}

	public function get_title() {
		return __( 'Medusa Product Grid', 'neverland-medusa' );
	}

	public function get_icon() {
		return 'eicon-products';
	}

	public function get_categories() {
		return array( 'general' );
	}

	public function get_keywords() {
		return array( 'medusa', 'product', 'grid', 'neverland' );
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
			'limit',
			array(
				'label'   => __( 'Number of products', 'neverland-medusa' ),
				'type'    => \Elementor\Controls_Manager::NUMBER,
				'min'     => 1,
				'max'     => 24,
				'step'    => 1,
				'default' => 4,
			)
		);

		$this->add_control(
			'columns',
			array(
				'label'       => __( 'Columns (desktop)', 'neverland-medusa' ),
				'type'        => \Elementor\Controls_Manager::NUMBER,
				'min'         => 1,
				'max'         => 6,
				'step'        => 1,
				'default'     => 3,
				'description' => __( 'Products per row on desktop widths. Tablet (2) and mobile (2) stay fixed regardless of this setting.', 'neverland-medusa' ),
			)
		);

		$this->add_control(
			'category_id',
			array(
				'label'       => __( 'Category', 'neverland-medusa' ),
				'type'        => \Elementor\Controls_Manager::SELECT2,
				'label_block' => true,
				'options'     => $this->get_category_options(),
				'default'     => '',
				'description' => __( 'Filter the grid to a single Medusa product category. Leave as "All categories" to keep showing the first N products, unfiltered.', 'neverland-medusa' ),
			)
		);

		$this->add_control(
			'is_curated',
			array(
				'label'        => __( 'Curated (fixed sort, no controls)', 'neverland-medusa' ),
				'type'         => \Elementor\Controls_Manager::SWITCHER,
				'default'      => '',
				'description'  => __( 'For highlight sections like a homepage "New Arrivals" block: this instance ignores the ?nvmd_sort=/?nvmd_view= URL params and never shows the sort dropdown/view toggle, so it always shows exactly what you configure here regardless of what a visitor is doing on a shop/category listing page elsewhere on the same site.', 'neverland-medusa' ),
			)
		);

		$this->add_control(
			'fixed_sort',
			array(
				'label'     => __( 'Sort order', 'neverland-medusa' ),
				'type'      => \Elementor\Controls_Manager::SELECT,
				'default'   => 'newest',
				'options'   => wp_list_pluck( self::SORT_OPTIONS, 'label' ),
				'condition' => array(
					'is_curated' => 'yes',
				),
			)
		);

		$this->end_controls_section();
	}

	/**
	 * Build the ['' => 'All categories', <id> => <name>, ...] options array
	 * for the Category SELECT2 control, by calling the Medusa Store API.
	 * Called from register_controls(), so this runs whenever the Elementor
	 * editor loads this widget's settings panel; Neverland_Medusa_Client
	 * caches the underlying request in a transient (same TTL as products),
	 * so this is not a live network call on every panel open.
	 *
	 * @return array
	 */
	private function get_category_options() {
		$options = array(
			'' => __( 'All categories', 'neverland-medusa' ),
		);

		$client = new Neverland_Medusa_Client();
		$result = $client->get_categories();

		if ( empty( $result['error'] ) && ! empty( $result['product_categories'] ) && is_array( $result['product_categories'] ) ) {
			foreach ( $result['product_categories'] as $category ) {
				if ( ! empty( $category['id'] ) && isset( $category['name'] ) ) {
					$options[ $category['id'] ] = $category['name'];
				}
			}
		}

		return $options;
	}

	/**
	 * Resolve a Medusa category *handle* (from the `/category/{handle}/`
	 * route) to the category *id* this widget's settings/query args use.
	 * Uses the same `get_categories()` call as `get_category_options()`
	 * (transient-cached in Neverland_Medusa_Client), so this doesn't add an
	 * extra live request per page load.
	 *
	 * @param string $handle
	 * @return string|null
	 */
	private function get_category_id_by_handle( string $handle ) {
		$client = new Neverland_Medusa_Client();
		$result = $client->get_categories();

		if ( empty( $result['error'] ) && ! empty( $result['product_categories'] ) && is_array( $result['product_categories'] ) ) {
			foreach ( $result['product_categories'] as $category ) {
				if ( isset( $category['handle'] ) && $category['handle'] === $handle && ! empty( $category['id'] ) ) {
					return $category['id'];
				}
			}
		}

		return null;
	}

	/**
	 * Sort options for the front-end "預設排序" dropdown. Keys are what
	 * shows up as `?nvmd_sort=` in the URL. 'default'/'newest' map to the
	 * Store API's own `order` param directly; the price options don't,
	 * because Medusa v2's product list `order` param only sorts by plain
	 * columns (title, created_at, ...) — calculated, region-dependent
	 * prices aren't a sortable column on that endpoint (verified: passing
	 * `order=-variants.prices.amount` silently no-ops). Price sorting is
	 * therefore done in PHP after fetching, see maybe_sort_by_price().
	 */
	const SORT_OPTIONS = array(
		'default'    => array( 'label' => '預設排序', 'api_order' => '-created_at' ),
		'newest'     => array( 'label' => '上架時間：新到舊', 'api_order' => '-created_at' ),
		'oldest'     => array( 'label' => '上架時間：舊到新', 'api_order' => 'created_at' ),
		'price_asc'  => array( 'label' => '價格：低到高', 'api_order' => null ),
		'price_desc' => array( 'label' => '價格：高到低', 'api_order' => null ),
	);

	/**
	 * "VIEW: 12 / 24 / ALL" options for the front-end count toggle.
	 */
	const VIEW_OPTIONS = array( '12', '24', 'all' );

	protected function render() {
		$settings = $this->get_settings_for_display();

		$is_curated = ! empty( $settings['is_curated'] ) && 'yes' === $settings['is_curated'];

		$configured_limit = isset( $settings['limit'] ) && '' !== $settings['limit']
			? absint( $settings['limit'] )
			: 4;

		if ( $configured_limit < 1 ) {
			$configured_limit = 4;
		}

		$columns = isset( $settings['columns'] ) && '' !== $settings['columns']
			? absint( $settings['columns'] )
			: 3;

		if ( $columns < 1 ) {
			$columns = 3;
		}

		if ( $is_curated ) {
			// 精選/固定排序：不理會網址參數，固定用小工具自己的設定——
			// 見類別開頭的說明,這是為了讓首頁「新品」這種強調區塊,不會被
			// 商店/分類列表頁的排序/數量網址參數牽動。
			$view  = '';
			$limit = $configured_limit;

			$sort = isset( $settings['fixed_sort'] ) ? sanitize_text_field( $settings['fixed_sort'] ) : 'newest';
			if ( ! isset( self::SORT_OPTIONS[ $sort ] ) ) {
				$sort = 'newest';
			}
		} else {
			// `?nvmd_view=` (12/24/all) lets a visitor override the widget's
			// configured "Number of products" without an editor round-trip —
			// mirrors the real storefront's "VIEW: 12 / 24 / ALL" toggle.
			$view = isset( $_GET['nvmd_view'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_view'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			if ( ! in_array( $view, self::VIEW_OPTIONS, true ) ) {
				$view = '';
			}

			if ( 'all' === $view ) {
				$limit = 100; // Fetch every API page below for the ALL view.
			} elseif ( '' !== $view ) {
				$limit = absint( $view );
			} else {
				$limit = $configured_limit;
			}

			// `?nvmd_sort=` lets a visitor change ordering — mirrors the real
			// storefront's "預設排序" dropdown.
			$sort = isset( $_GET['nvmd_sort'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_sort'] ) ) : 'default'; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			if ( ! isset( self::SORT_OPTIONS[ $sort ] ) ) {
				$sort = 'default';
			}
		}

		$category_id = isset( $settings['category_id'] ) ? sanitize_text_field( $settings['category_id'] ) : '';

		// The `/category/{handle}/` route (Neverland_Rewrite_Routes) sets
		// this query var, overriding the widget's fixed Category setting —
		// same "one template, any handle" pattern as the single-product
		// widget's `nvmd_product_handle`. The route carries a *handle*, but
		// this widget's own setting stores a category *id*, so resolve it
		// via the same cached category list used to build the Category
		// control's options.
		$route_category_handle = get_query_var( Neverland_Rewrite_Routes::CATEGORY_QUERY_VAR );
		if ( ! empty( $route_category_handle ) ) {
			// The rewrite rule's regex capture is the raw, still
			// percent-encoded request path segment — WordPress does not
			// urldecode() custom query vars the way it does built-ins like
			// `pagename` — so a handle with non-ASCII characters (e.g.
			// "期間sale") arrives as "%E6%9C%9F..." and must be decoded
			// before comparing against Medusa's raw `handle` field.
			$route_category_handle = sanitize_text_field( rawurldecode( $route_category_handle ) );
			$resolved_id            = $this->get_category_id_by_handle( $route_category_handle );
			if ( $resolved_id ) {
				$category_id = $resolved_id;
			}
		}

		wp_enqueue_style(
			'neverland-medusa-widget',
			NEVERLAND_MEDUSA_URL . 'assets/css/widget.css',
			array(),
			NEVERLAND_MEDUSA_VERSION
		);
		neverland_medusa_enqueue_oceanwp_styles();

		$client = new Neverland_Medusa_Client();

		$is_price_sort = null === self::SORT_OPTIONS[ $sort ]['api_order'];
		$show_all = ! $is_curated && 'all' === $view;
		// Use a private query parameter so WordPress does not interpret the
		// catalogue page number as pagination of the underlying template page.
		$page_number = $is_curated || $show_all ? 1 : max( 1, absint( $_GET['nvmd_page'] ?? 1 ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$query_args = array(
			'limit'  => $is_price_sort || $show_all ? 100 : $limit,
			'offset' => $is_price_sort || $show_all ? 0 : ( $page_number - 1 ) * $limit,
			'order'  => $is_price_sort ? '-created_at' : self::SORT_OPTIONS[ $sort ]['api_order'],
		);

		$category_label = '';

		if ( '' !== $category_id ) {
			$query_args['category_id'] = $category_id;

			// Look the human-readable category name back up (from the same
			// cached options list) so the template can show what the grid
			// is currently filtered to.
			$category_options = $this->get_category_options();
			if ( isset( $category_options[ $category_id ] ) ) {
				$category_label = $category_options[ $category_id ];
			}
		}

		// 精選/固定排序的實例（如首頁新品區）通常旁邊已經有自己的標題
		// （Elementor 的獨立標題小工具），不需要再重複顯示這個分類名稱
		// 當標題用——那是給商店/分類列表頁單獨使用這個小工具時才需要的。
		if ( $is_curated ) {
			$category_label = '';
		}

		$result = $client->get_products( $query_args );

		// Price order must be calculated over the complete category, not just
		// its first 100 products. ALL also follows the API's real count.
		if ( ( $is_price_sort || $show_all ) && empty( $result['error'] ) ) {
			while ( count( $result['products'] ?? array() ) < (int) ( $result['count'] ?? 0 ) ) {
				$query_args['offset'] = count( $result['products'] );
				$next = $client->get_products( $query_args );
				if ( ! empty( $next['error'] ) || empty( $next['products'] ) ) {
					$result = array( 'error' => true, 'message' => __( '商品載入不完整，請稍後再試。', 'neverland-medusa' ) );
					break;
				}
				$result['products'] = array_merge( $result['products'], $next['products'] );
			}
		}

		$total_pages = $show_all ? 1 : max( 1, (int) ceil( (int) ( $result['count'] ?? 0 ) / $limit ) );
		if ( empty( $result['error'] ) && $page_number > $total_pages ) {
			$page_number = $total_pages;
			if ( ! $is_price_sort ) {
				$query_args['offset'] = ( $page_number - 1 ) * $limit;
				$result = $client->get_products( $query_args );
			}
		}
		if ( $is_price_sort && empty( $result['error'] ) ) {
			$result['products'] = $this->sort_by_price( $result['products'] ?? array(), 'price_asc' === $sort );
			if ( ! $show_all ) {
				$result['products'] = array_slice( $result['products'], ( $page_number - 1 ) * $limit, $limit );
			}
		}
		$pagination_enabled = ! $is_curated && ! $show_all;
		$grid_id = 'nvmd-grid-' . $this->get_id();
		$catalog_url = '' !== $category_id && ! empty( $route_category_handle )
			? home_url( '/category/' . rawurlencode( $route_category_handle ) . '/' )
			: home_url( '/shop/' );

		// 精選/固定排序時刻意不設定這四個變數——product-grid.php 用
		// isset() 判斷要不要顯示排序下拉/數量切換 UI，首頁強調區塊不需要
		// 讓訪客自己調整。
		if ( ! $is_curated ) {
			$current_sort = $sort;
			$current_view = '' !== $view ? $view : (string) $configured_limit;
			$sort_options = self::SORT_OPTIONS;
			$view_options = self::VIEW_OPTIONS;
		}

		include NEVERLAND_MEDUSA_PATH . 'templates/product-grid.php';
	}

	/**
	 * Sort a list of Medusa products by their first variant's calculated
	 * price. Products with no resolvable price sort to the end either way,
	 * rather than throwing off the order with a null/0 comparison.
	 *
	 * @param array $products
	 * @param bool  $ascending
	 * @return array
	 */
	private function sort_by_price( array $products, bool $ascending ): array {
		$get_amount = static function ( $product ) {
			$amount = $product['variants'][0]['calculated_price']['calculated_amount'] ?? null;
			return null === $amount ? null : (float) $amount;
		};

		usort(
			$products,
			function ( $a, $b ) use ( $get_amount, $ascending ) {
				$amount_a = $get_amount( $a );
				$amount_b = $get_amount( $b );

				if ( null === $amount_a && null === $amount_b ) {
					return 0;
				}
				if ( null === $amount_a ) {
					return 1;
				}
				if ( null === $amount_b ) {
					return -1;
				}

				return $ascending ? $amount_a <=> $amount_b : $amount_b <=> $amount_a;
			}
		);

		return $products;
	}
}
