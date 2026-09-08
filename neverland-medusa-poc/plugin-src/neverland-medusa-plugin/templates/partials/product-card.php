<?php
/**
 * Single product card partial.
 *
 * Phase 5 tried reusing OceanWP's own WooCommerce archive-product markup
 * (`.product`/`.woo-entry-inner`/`.price-wrap`) so the theme's CSS would
 * style it for free. Phase 7 found that CSS is only loaded when
 * `OCEANWP_WOOCOMMERCE_ACTIVE` is true (confirmed via
 * `document.styleSheets` — none of those selectors have matching rules on
 * this WooCommerce-deactivated sandbox), so this now emits our own
 * `nvmd-product-card__*` classes, styled by
 * assets/css/medusa-oceanwp-archive.css (values copied from OceanWP's real
 * CSS, but owned independently of WooCommerce being active).
 *
 * Caller is responsible for the outer `<ul class="nvmd-product-grid">`
 * wrapper — this partial only renders one `<li class="nvmd-product-card">`.
 *
 * Expects `$product` (a Medusa Store API product array) in scope. Relies
 * on `neverland_medusa_format_price()` from includes/functions.php.
 *
 * The `.owp-quick-view` trigger link (2026-08-19) is deliberately the same
 * class name OceanWP's own Quick View button uses — see
 * includes/class-quick-view.php's docblock for why.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$title     = $product['title'] ?? __( 'Untitled product', 'neverland-medusa' );
$thumbnail = $product['thumbnail'] ?? '';
$handle    = $product['handle'] ?? '';

$first_variant = ! empty( $product['variants'][0] ) ? $product['variants'][0] : null;
$price         = $first_variant ? neverland_medusa_format_price( $first_variant ) : null;
$variant_count = is_array( $product['variants'] ?? null ) ? count( $product['variants'] ) : 0;

// 已售完政策（跟使用者確認過）：庫存數字抓不到（沒開追蹤）或確定是 0，
// 都當已售完——見 includes/functions.php 的
// neverland_medusa_is_product_sold_out() 說明。商品格子沒有規格選擇器，
// 要所有規格都賣完才把整張卡片鎖住；只要還有一個規格買得到，就照樣讓
// 客人點進商品頁自己選（跟單一規格商品的加入購物車按鈕是否可用無關）。
$sold_out = neverland_medusa_is_product_sold_out( $product );

$detail_url = $handle ? home_url( '/product/' . rawurlencode( $handle ) . '/' ) : '';
?>
<li class="nvmd-product-card">
	<div class="nvmd-product-card__inner">

		<div class="nvmd-product-card__image-wrap">
			<a class="nvmd-product-card__image" <?php echo $detail_url ? 'href="' . esc_url( $detail_url ) . '"' : ''; ?>>
				<?php if ( $thumbnail ) : ?>
					<img src="<?php echo esc_url( $thumbnail ); ?>" alt="<?php echo esc_attr( $title ); ?>" loading="lazy" />
				<?php endif; ?>
			</a>
			<?php if ( $sold_out ) : ?>
				<span class="nvmd-product-card__stock-badge"><?php esc_html_e( '已售完', 'neverland-medusa' ); ?></span>
			<?php endif; ?>
			<?php if ( $handle ) : ?>
				<?php
				$quick_view_label = sprintf(
					/* translators: %s: product title */
					__( 'Quickly preview %s', 'neverland-medusa' ),
					$title
				);
				?>
				<a href="#" class="owp-quick-view" data-nvmd-quick-view="<?php echo esc_attr( $handle ); ?>" aria-label="<?php echo esc_attr( $quick_view_label ); ?>">
					<?php esc_html_e( '快速預覽', 'neverland-medusa' ); ?>
				</a>
			<?php endif; ?>
		</div>

		<h2 class="nvmd-product-card__title">
			<?php if ( $detail_url ) : ?>
				<a href="<?php echo esc_url( $detail_url ); ?>"><?php echo esc_html( $title ); ?></a>
			<?php else : ?>
				<span><?php echo esc_html( $title ); ?></span>
			<?php endif; ?>
		</h2>

		<div class="nvmd-product-card__price">
			<?php echo $price ? esc_html( $price ) : esc_html__( 'Price unavailable', 'neverland-medusa' ); ?>
		</div>

		<div class="nvmd-product-card__btn-wrap">
			<?php if ( $sold_out ) : ?>
				<span class="nvmd-product-card__button nvmd-product-card__button--sold-out">
					<?php esc_html_e( '已售完', 'neverland-medusa' ); ?>
				</span>
			<?php elseif ( $variant_count > 1 && $detail_url ) : ?>
				<?php
				// A variable product's real "add to cart" in WooCommerce's
				// own loop template is a link to the product page (variant
				// selector lives there), with button text "選擇規格" —
				// same behavior, not a workaround.
				?>
				<a href="<?php echo esc_url( $detail_url ); ?>" class="nvmd-product-card__button">
					<?php esc_html_e( '選擇規格', 'neverland-medusa' ); ?>
				</a>
			<?php elseif ( $first_variant && ! empty( $first_variant['id'] ) ) : ?>
				<form class="nvmd-product-card__add-to-cart" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Cart_Controller::ADD_TO_CART_ACTION ); ?>" />
					<input type="hidden" name="variant_id" value="<?php echo esc_attr( $first_variant['id'] ); ?>" />
					<?php wp_nonce_field( Neverland_Cart_Controller::ADD_TO_CART_ACTION, Neverland_Cart_Controller::ADD_TO_CART_NONCE_FIELD ); ?>
					<input
						type="number"
						name="quantity"
						value="1"
						min="1"
						step="1"
						class="nvmd-product-card__qty-input"
						aria-label="<?php esc_attr_e( '數量', 'neverland-medusa' ); ?>"
					/>
					<button type="submit" class="nvmd-product-card__button">
						<?php esc_html_e( '加入購物車', 'neverland-medusa' ); ?>
					</button>
				</form>
			<?php endif; ?>
		</div>

	</div>
</li>
