<?php
/**
 * Rebuild the reusable `/product/{handle}/` Elementor page from independent
 * Medusa widgets. Run inside the WordPress container:
 * php /path/to/apply-elementor-product-template.php
 */

if ( 'cli' !== PHP_SAPI ) {
	exit( 1 );
}

require '/var/www/html/wp-load.php';

$page = get_page_by_path( 'product' );
if ( ! $page ) {
	fwrite( STDERR, "Product template page not found.\n" );
	exit( 1 );
}

$previous_data = get_post_meta( $page->ID, '_elementor_data', true );
if ( $previous_data && ! get_post_meta( $page->ID, '_neverland_medusa_elementor_backup', true ) ) {
	update_post_meta( $page->ID, '_neverland_medusa_elementor_backup', $previous_data );
}

$widget = static function ( $id, $type, $settings = array() ) {
	return array(
		'id'         => $id,
		'elType'     => 'widget',
		'widgetType' => $type,
		'settings'   => $settings,
		'elements'   => array(),
	);
};

$column = static function ( $id, $size, $elements ) {
	return array(
		'id'       => $id,
		'elType'   => 'column',
		'settings' => array( '_column_size' => $size, '_inline_size' => $size ),
		'elements' => $elements,
	);
};

$section = static function ( $id, $elements, $settings = array() ) {
	return array(
		'id'       => $id,
		'elType'   => 'section',
		'settings' => $settings,
		'elements' => $elements,
	);
};

$data = array(
	$section(
		'a8e0101',
		array(
			$column( 'b8e0101', 52, array( $widget( 'c8e0101', 'neverland_medusa_product_gallery' ) ) ),
			$column(
				'd8e0101',
				48,
				array(
					$widget( 'e8e0101', 'neverland_medusa_product_navigation' ),
					$widget( 'f8e0101', 'neverland_medusa_product_title' ),
					$widget( 'a8e0102', 'neverland_medusa_product_price' ),
					$widget( 'b8e0102', 'text-editor', array( 'editor' => '<p class="nvmd-product-single__notice">{官網滿2000免運加贈品牌吊飾}</p>' ) ),
					$widget( 'c8e0102', 'neverland_medusa_product_purchase' ),
					$widget( 'd8e0102', 'neverland_medusa_product_meta' ),
				)
			),
		),
		array( 'gap' => 'wide' )
	),
	$section( 'e8e0102', array( $column( 'f8e0102', 100, array( $widget( 'a8e0103', 'neverland_medusa_product_tabs' ) ) ) ) ),
	$section( 'b8e0103', array( $column( 'c8e0103', 100, array( $widget( 'd8e0103', 'neverland_medusa_related_products' ) ) ) ) ),
);

update_post_meta( $page->ID, '_elementor_data', wp_slash( wp_json_encode( $data ) ) );
update_post_meta( $page->ID, '_elementor_edit_mode', 'builder' );
update_post_meta( $page->ID, '_elementor_version', defined( 'ELEMENTOR_VERSION' ) ? ELEMENTOR_VERSION : '3.28.3' );

if ( class_exists( '\\Elementor\\Plugin' ) ) {
	\Elementor\Plugin::instance()->files_manager->clear_cache();
}

echo 'Updated Elementor product template page ' . $page->ID . " with reusable Medusa widgets.\n";
