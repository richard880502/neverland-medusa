<?php
/**
 * Search results template for [medusa_search_results].
 *
 * Expects in scope:
 * - $keyword  The `?s=` search term (already sanitized by the shortcode).
 * - $result   ['products' => [...]] or an error shape from
 *             Neverland_Medusa_Client::get_products().
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

?>
<div class="neverland-medusa-grid neverland-medusa-search-results">

	<h1 class="page-title woocommerce-products-header__title">
		<?php
		echo esc_html(
			sprintf(
				/* translators: %s: the search keyword the visitor typed */
				__( '搜尋結果：%s', 'neverland-medusa' ),
				$keyword
			)
		);
		?>
	</h1>

	<?php if ( '' === $keyword ) : ?>

		<p><?php esc_html_e( '請輸入關鍵字進行搜尋。', 'neverland-medusa' ); ?></p>

	<?php elseif ( ! empty( $result['error'] ) ) : ?>

		<p class="neverland-medusa-error">
			<?php
			echo esc_html(
				sprintf(
					/* translators: %s: error message from the Medusa API client */
					__( '搜尋時發生錯誤：%s', 'neverland-medusa' ),
					$result['message'] ?? __( 'unknown error', 'neverland-medusa' )
				)
			);
			?>
		</p>

	<?php elseif ( empty( $result['products'] ) || ! is_array( $result['products'] ) ) : ?>

		<p><?php esc_html_e( '找不到符合的商品。', 'neverland-medusa' ); ?></p>

	<?php else : ?>

		<ul class="nvmd-product-grid">
			<?php foreach ( $result['products'] as $product ) : ?>
				<?php include NEVERLAND_MEDUSA_PATH . 'templates/partials/product-card.php'; ?>
			<?php endforeach; ?>
		</ul>

	<?php endif; ?>

</div>
