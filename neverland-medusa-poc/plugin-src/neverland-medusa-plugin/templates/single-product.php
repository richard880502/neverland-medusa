<?php
/**
 * Single product template, used by the [medusa_product] shortcode.
 *
 * Expects a `$product` variable in scope, which may be:
 * - a Medusa product array (from /store/products), or
 * - null (not found), or
 * - an error shape: ['error' => true, 'message' => '...'].
 *
 * Read-only display only. No add-to-cart / price-buy actions here.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

?>
<div class="neverland-medusa-single">
	<?php if ( ! empty( $product['error'] ) ) : ?>

		<p class="neverland-medusa-error">
			<?php
			echo esc_html(
				sprintf(
					/* translators: %s: error message from the Medusa API client */
					__( 'Could not load Medusa product: %s', 'neverland-medusa' ),
					$product['message'] ?? __( 'unknown error', 'neverland-medusa' )
				)
			);
			?>
		</p>

	<?php elseif ( empty( $product ) || ! is_array( $product ) ) : ?>

		<p class="neverland-medusa-error"><?php esc_html_e( 'Medusa product not found.', 'neverland-medusa' ); ?></p>

	<?php else : ?>

		<?php
		$title       = $product['title'] ?? __( 'Untitled product', 'neverland-medusa' );
		$description = $product['description'] ?? '';
		$thumbnail   = $product['thumbnail'] ?? '';

		$first_variant = ! empty( $product['variants'][0] ) ? $product['variants'][0] : null;
		$price         = $first_variant ? neverland_medusa_format_price( $first_variant ) : null;
		?>
		<div class="nvmd-product-single">
			<div class="nvmd-product-single__gallery">
				<?php if ( $thumbnail ) : ?>
					<img src="<?php echo esc_url( $thumbnail ); ?>" alt="<?php echo esc_attr( $title ); ?>" loading="lazy" />
				<?php else : ?>
					<div class="neverland-medusa-card__image-placeholder"></div>
				<?php endif; ?>
			</div>
			<div class="nvmd-product-single__summary">
				<h2 class="nvmd-product-single__title"><?php echo esc_html( $title ); ?></h2>
				<p class="nvmd-product-single__price">
					<?php echo $price ? esc_html( $price ) : esc_html__( 'Price unavailable', 'neverland-medusa' ); ?>
				</p>
				<?php if ( $description ) : ?>
					<div class="nvmd-product-single__short-description"><p><?php echo esc_html( $description ); ?></p></div>
				<?php endif; ?>
			</div>
		</div>

	<?php endif; ?>
</div>
