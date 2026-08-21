<?php
/**
 * Synchronise the OceanWP primary/mobile menu with Medusa category routes.
 *
 * Run inside the WordPress container. The original menu is backed up once in
 * the `neverland_medusa_primary_menu_backup` option before any mutation.
 */

require_once '/var/www/html/wp-load.php';

$locations = get_nav_menu_locations();
$menu_id   = (int) ( $locations['main_menu'] ?? 0 );

if ( ! $menu_id ) {
	throw new RuntimeException( 'OceanWP main_menu has no assigned menu.' );
}

$items = wp_get_nav_menu_items( $menu_id ) ?: array();

if ( false === get_option( 'neverland_medusa_primary_menu_backup', false ) ) {
	$backup = array_map(
		static function ( $item ) {
			return array(
				'id'         => (int) $item->ID,
				'parent_id'  => (int) $item->menu_item_parent,
				'order'      => (int) $item->menu_order,
				'title'      => $item->title,
				'url'        => $item->url,
				'type'       => $item->type,
				'object'     => $item->object,
				'object_id'  => (int) $item->object_id,
			);
		},
		$items
	);
	add_option( 'neverland_medusa_primary_menu_backup', $backup, '', false );
}

$find_item = static function ( string $title, int $parent_id = 0 ) use ( &$items ) {
	foreach ( $items as $item ) {
		if ( (int) $item->menu_item_parent === $parent_id && trim( $item->title ) === $title ) {
			return $item;
		}
	}
	return null;
};

$upsert = static function ( string $title, string $path, int $parent_id, int $position ) use ( $menu_id, &$items, $find_item ) {
	$existing = $find_item( $title, $parent_id );
	$args     = array(
		'menu-item-title'     => $title,
		'menu-item-url'       => home_url( $path ),
		'menu-item-type'      => 'custom',
		'menu-item-status'    => 'publish',
		'menu-item-parent-id' => $parent_id,
		'menu-item-position'  => $position,
	);
	$item_id = wp_update_nav_menu_item( $menu_id, $existing ? (int) $existing->ID : 0, $args );
	if ( is_wp_error( $item_id ) ) {
		throw new RuntimeException( $item_id->get_error_message() );
	}
	$items = wp_get_nav_menu_items( $menu_id ) ?: array();
	return (int) $item_id;
};

$neverland = $find_item( 'Neverland' );
$select    = $find_item( 'Select / 選品品牌' );

if ( ! $neverland || ! $select ) {
	throw new RuntimeException( 'Expected Neverland/Select parent menu items were not found.' );
}

// Parents and every child point at Medusa handle-based routes. New products
// therefore require no extra WordPress page or menu template.
$upsert( 'Neverland', '/category/neverland/', 0, 8 );
$items     = wp_get_nav_menu_items( $menu_id ) ?: array();
$neverland = $find_item( 'Neverland' );

$neverland_children = array(
	array( 'NL-All / 全部商品', '/category/neverland/' ),
	array( 'NL-Top / 上身', '/category/nl-top/' ),
	array( 'NL-Bottoms / 下身', '/category/nl-bottoms/' ),
	array( 'NL-Outerwears / 外衣', '/category/nl-outerwears/' ),
	array( 'NL-Accessory / 配件', '/category/nl-accessory/' ),
	array( 'NL-Others / 小物', '/category/nl-others/' ),
);

$position = 9;
foreach ( $neverland_children as $child ) {
	$upsert( $child[0], $child[1], (int) $neverland->ID, $position++ );
}

$items  = wp_get_nav_menu_items( $menu_id ) ?: array();
$select = $find_item( 'Select / 選品品牌' );
$upsert( 'Select / 選品品牌', '/category/select-%E9%81%B8%E5%93%81%E5%93%81%E7%89%8C/', 0, $position++ );
$items  = wp_get_nav_menu_items( $menu_id ) ?: array();
$select = $find_item( 'Select / 選品品牌' );
$upsert( 'Shao', '/category/shao/', (int) $select->ID, $position++ );

// Reassign both OceanWP locations explicitly so desktop and mobile can never
// drift onto different menus.
$locations['main_menu']   = $menu_id;
$locations['mobile_menu'] = $menu_id;
set_theme_mod( 'nav_menu_locations', $locations );

echo "Menu {$menu_id} synchronised; backup option created/preserved.\n";
