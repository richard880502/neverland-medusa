<?php
/** Standalone catalogue regression: docker run --rm -v "$PWD:/workspace:ro" php:8.2-cli php /workspace/neverland-medusa-poc/scripts/test-product-grid.php */
namespace Elementor {
	class Widget_Base {
		public $settings = array();
		public function get_settings_for_display() { return $this->settings; }
		public function get_id() { return 'test-grid'; }
	}
}
namespace {
	define( 'ABSPATH', __DIR__ );
	$fixtures = sys_get_temp_dir() . '/nvmd-grid-test-' . getmypid() . '/';
	mkdir( $fixtures . 'templates', 0700, true );
	file_put_contents( $fixtures . 'templates/product-grid.php', '<?php $GLOBALS["rendered"] = compact("result", "page_number", "total_pages", "pagination_enabled");' );
	define( 'NEVERLAND_MEDUSA_PATH', $fixtures );
	define( 'NEVERLAND_MEDUSA_URL', '/' );
	define( 'NEVERLAND_MEDUSA_VERSION', 'test' );
	function absint( $v ) { return abs( (int) $v ); }
	function sanitize_text_field( $v ) { return (string) $v; }
	function wp_unslash( $v ) { return $v; }
	function __( $v, $domain = '' ) { return $v; }
	function wp_enqueue_style( ...$v ) {}
	function neverland_medusa_enqueue_oceanwp_styles() {}
	function home_url( $v ) { return 'https://example.test' . $v; }
	function get_query_var( $v ) { return $GLOBALS['category'] ?? ''; }
	class Neverland_Rewrite_Routes { const CATEGORY_QUERY_VAR = 'category'; }
	class Neverland_Medusa_Client {
		public static $products = array();
		public static $fail_offset = null;
		public function get_categories() { return array( 'product_categories' => array( array( 'id' => 'tops', 'handle' => 'tops', 'name' => 'Tops' ) ) ); }
		public function get_products( $args ) {
			if ( null !== self::$fail_offset && ( $args['offset'] ?? 0 ) >= self::$fail_offset ) { return array( 'error' => true ); }
			$products = self::$products;
			if ( isset( $args['category_id'] ) ) { $products = array_values( array_filter( $products, fn( $p ) => $p['category_id'] === $args['category_id'] ) ); }
			usort( $products, fn( $a, $b ) => 'created_at' === $args['order'] ? $a['id'] <=> $b['id'] : $b['id'] <=> $a['id'] );
			return array( 'products' => array_slice( $products, $args['offset'] ?? 0, $args['limit'] ), 'count' => count( $products ) );
		}
	}
	require __DIR__ . '/../plugin-src/neverland-medusa-plugin/includes/class-elementor-widget.php';
	class Grid_Test extends Neverland_Medusa_Product_Grid_Widget {
		public function run( $query, $settings = array() ) {
			$_GET = $query;
			$this->settings = array_merge( array( 'limit' => 12 ), $settings );
			$this->render();
			return $GLOBALS['rendered'];
		}
	}
	function check( $ok, $message ) { if ( ! $ok ) { throw new \RuntimeException( $message ); } echo "PASS: $message\n"; }
	for ( $i = 1; $i <= 237; $i++ ) {
		Neverland_Medusa_Client::$products[] = array( 'id' => $i, 'category_id' => $i % 2 ? 'tops' : 'other', 'variants' => array( array( 'calculated_price' => array( 'calculated_amount' => $i ) ) ) );
	}
	$grid = new Grid_Test();
	$a = $grid->run( array() ); $b = $grid->run( array( 'nvmd_page' => 2 ) );
	check( 20 === $a['total_pages'] && 225 === $b['result']['products'][0]['id'], 'Default second page advances beyond the first twelve products' );
	check( ! array_intersect( array_column( $a['result']['products'], 'id' ), array_column( $b['result']['products'], 'id' ) ), 'Consecutive pages do not repeat products' );
	$a = $grid->run( array( 'nvmd_sort' => 'price_asc', 'nvmd_page' => 2 ) );
	check( range( 13, 24 ) === array_column( $a['result']['products'], 'id' ), 'Price order includes products beyond the first hundred before paging' );
	$a = $grid->run( array( 'nvmd_sort' => 'price_desc', 'nvmd_view' => '24', 'nvmd_page' => 2 ) );
	check( range( 213, 190 ) === array_column( $a['result']['products'], 'id' ), 'Descending price and 24 per page preserve the correct slice' );
	$a = $grid->run( array( 'nvmd_view' => 'all', 'nvmd_page' => 9 ) );
	check( 237 === count( $a['result']['products'] ) && ! $a['pagination_enabled'], 'ALL displays more than 200 products and ignores an old page number' );
	$GLOBALS['category'] = 'tops';
	$a = $grid->run( array( 'nvmd_sort' => 'price_asc', 'nvmd_page' => 2 ) );
	check( range( 25, 47, 2 ) === array_column( $a['result']['products'], 'id' ), 'Category constraint survives every price-sorting fetch' );
	$GLOBALS['category'] = '';
	$a = $grid->run( array( 'nvmd_view' => 'all', 'nvmd_page' => 9 ), array( 'is_curated' => 'yes', 'limit' => 16 ) );
	check( 16 === count( $a['result']['products'] ) && 1 === $a['page_number'] && ! $a['pagination_enabled'], 'Homepage curated grid ignores catalogue query parameters' );
	$a = $grid->run( array( 'nvmd_page' => 999 ) );
	check( 20 === $a['page_number'] && 9 === count( $a['result']['products'] ), 'Out-of-range page recovers to the last available page' );
	Neverland_Medusa_Client::$fail_offset = 100;
	$a = $grid->run( array( 'nvmd_sort' => 'price_asc' ) );
	check( ! empty( $a['result']['error'] ), 'A failed later API page never displays a misleading partial price order' );
	Neverland_Medusa_Client::$fail_offset = null;
	Neverland_Medusa_Client::$products = array();
	$a = $grid->run( array( 'nvmd_page' => 4 ) );
	check( empty( $a['result']['products'] ) && 1 === $a['page_number'], 'Empty catalogue remains valid' );
	unlink( $fixtures . 'templates/product-grid.php' ); rmdir( $fixtures . 'templates' ); rmdir( $fixtures );
}
