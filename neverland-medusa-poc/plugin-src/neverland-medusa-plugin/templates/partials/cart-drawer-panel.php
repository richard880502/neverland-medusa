<?php
/**
 * Cart drawer trigger button + slide-in panel shell for
 * Neverland_Cart_Drawer_Widget.
 *
 * Expects `$cart_count` (int) in scope. The panel body starts empty —
 * assets/js/cart-drawer.js fetches the same nvmd_mini_cart endpoint
 * Neverland_Mini_Cart_Widget already serves (rendered from
 * templates/partials/mini-cart-content.php) and injects it on click, the
 * exact content/markup the header's hover dropdown already uses.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<div class="nvmd-cart-drawer-trigger">
	<button type="button" class="nvmd-cart-drawer-trigger__button" aria-label="<?php esc_attr_e( '購物車', 'neverland-medusa' ); ?>">
		<?php echo oceanwp_icon( 'icon_handbag', false ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>
		<span class="nvmd-cart-drawer-trigger__count"><?php echo (int) $cart_count; ?></span>
	</button>
</div>

<div id="nvmd-cart-drawer" class="nvmd-panel nvmd-cart-drawer" aria-hidden="true">
	<div class="nvmd-panel__overlay"></div>
	<div class="nvmd-panel__content-wrap">
		<div class="nvmd-panel__header">
			<h2 class="nvmd-panel__title"><?php esc_html_e( '購物車', 'neverland-medusa' ); ?></h2>
			<button type="button" class="nvmd-panel__close" aria-label="<?php esc_attr_e( '關閉', 'neverland-medusa' ); ?>">&times;</button>
		</div>
		<div class="nvmd-panel__body nvmd-cart-drawer__body"></div>
	</div>
</div>
