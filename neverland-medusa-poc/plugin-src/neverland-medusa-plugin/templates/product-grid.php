<?php
/**
 * Product grid template.
 *
 * Expects a `$result` array in scope, shaped like the Medusa Store API
 * /store/products response: ['products' => [...], 'count' => ..., ...]
 * or an error shape: ['error' => true, 'message' => '...'].
 *
 * Phase 2 added an "Add to cart" form per card. It always uses the
 * product's first variant (no size/option picker in this POC — see plan
 * docs) and posts to admin-post.php, handled by
 * Neverland_Cart_Controller::handle_add_to_cart().
 *
 * Phase 3 adds an optional `$category_label` string in scope (set by
 * Neverland_Medusa_Product_Grid_Widget::render() when the widget's Category
 * control is set to something other than "All categories"). Empty string
 * when no category filter is active, so existing pages using this widget
 * keep rendering exactly as before.
 *
 * An optional `$columns` int (2026-08-19, the widget's "Columns (desktop)"
 * control) sets a `--nvmd-grid-columns` CSS custom property inline on the
 * `<ul>`; assets/css/medusa-oceanwp-archive.css's `.nvmd-product-grid` rule
 * reads it with a `3` fallback, so callers that don't set `$columns` (the
 * search-results and related-products templates, which include
 * templates/partials/product-card.php directly without going through this
 * file's own `<ul>`) are unaffected.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<div class="neverland-medusa-grid" id="<?php echo esc_attr( $grid_id ?? wp_unique_id( 'nvmd-grid-' ) ); ?>">
	<?php
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only display of a notice set by handle_add_to_cart()'s redirect, not a state change.
	$nvmd_notice     = isset( $_GET['nvmd_notice'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_notice'] ) ) : '';
	// phpcs:ignore WordPress.Security.NonceVerification.Recommended
	$nvmd_notice_msg = isset( $_GET['nvmd_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_msg'] ) ) : '';
	?>
	<?php if ( 'added' === $nvmd_notice ) : ?>
		<p class="neverland-medusa-success"><?php esc_html_e( '已加入購物車。', 'neverland-medusa' ); ?></p>
	<?php elseif ( 'error' === $nvmd_notice && $nvmd_notice_msg ) : ?>
		<p class="neverland-medusa-error"><?php echo esc_html( $nvmd_notice_msg ); ?></p>
	<?php endif; ?>

	<?php if ( ! empty( $result['error'] ) ) : ?>

		<p class="neverland-medusa-error">
			<?php
			echo esc_html(
				sprintf(
					/* translators: %s: error message from the Medusa API client */
					__( 'Could not load products: %s', 'neverland-medusa' ),
					$result['message'] ?? __( 'unknown error', 'neverland-medusa' )
				)
			);
			?>
		</p>

	<?php elseif ( empty( $result['products'] ) || ! is_array( $result['products'] ) ) : ?>

		<?php if ( ! empty( $category_label ) ) : ?>
			<p class="neverland-medusa-error">
				<?php
				echo esc_html(
					sprintf(
						/* translators: %s: category name */
						__( 'No products found in category "%s".', 'neverland-medusa' ),
						$category_label
					)
				);
				?>
			</p>
		<?php else : ?>
			<p class="neverland-medusa-error"><?php esc_html_e( 'No products found.', 'neverland-medusa' ); ?></p>
		<?php endif; ?>

	<?php else : ?>

		<?php if ( ! empty( $category_label ) ) : ?>
			<h1 class="page-title woocommerce-products-header__title">
				<?php echo esc_html( $category_label ); ?>
			</h1>
		<?php endif; ?>

		<?php if ( isset( $sort_options, $view_options, $current_sort, $current_view ) ) : ?>
			<div class="neverland-medusa-grid__controls">
				<form method="get" class="neverland-medusa-grid__sort-form">
					<?php if ( '' !== $current_view ) : ?>
						<input type="hidden" name="nvmd_view" value="<?php echo esc_attr( $current_view ); ?>" />
					<?php endif; ?>
					<label class="screen-reader-text" for="<?php echo esc_attr( $grid_id . '-sort' ); ?>">
						<?php esc_html_e( '排序方式', 'neverland-medusa' ); ?>
					</label>
					<select name="nvmd_sort" id="<?php echo esc_attr( $grid_id . '-sort' ); ?>" onchange="this.form.submit()">
						<?php foreach ( $sort_options as $sort_key => $sort_option ) : ?>
							<option value="<?php echo esc_attr( $sort_key ); ?>" <?php selected( $current_sort, $sort_key ); ?>>
								<?php echo esc_html( $sort_option['label'] ); ?>
							</option>
						<?php endforeach; ?>
					</select>
				</form>

				<div class="neverland-medusa-grid__view-toggle">
					<?php esc_html_e( 'VIEW:', 'neverland-medusa' ); ?>
					<?php foreach ( $view_options as $view_key ) : ?>
						<?php
						$view_url = add_query_arg(
							array(
								'nvmd_view' => $view_key,
								'nvmd_page' => false,
								'nvmd_sort' => $current_sort,
							)
						);
						?>
						<a
							href="<?php echo esc_url( $view_url ); ?>"
							<?php echo $current_view === $view_key ? 'aria-current="true"' : ''; ?>
							class="neverland-medusa-grid__view-link<?php echo $current_view === $view_key ? ' is-active' : ''; ?>"
						>
							<?php echo esc_html( 'all' === $view_key ? __( 'ALL', 'neverland-medusa' ) : $view_key ); ?>
						</a>
					<?php endforeach; ?>
				</div>
			</div>
		<?php endif; ?>

		<ul class="nvmd-product-grid"<?php echo isset( $columns ) ? ' style="--nvmd-grid-columns: ' . esc_attr( $columns ) . '"' : ''; ?>>
			<?php foreach ( $result['products'] as $product ) : ?>
				<?php include NEVERLAND_MEDUSA_PATH . 'templates/partials/product-card.php'; ?>
			<?php endforeach; ?>
		</ul>

		<?php if ( ! empty( $pagination_enabled ) && $total_pages > 1 ) : ?>
			<nav class="nvmd-pagination" aria-label="<?php esc_attr_e( '商品分頁', 'neverland-medusa' ); ?>">
				<?php
				echo wp_kses_post( paginate_links( array(
					'base' => add_query_arg( array( 'nvmd_page' => '%#%', 'nvmd_sort' => $current_sort, 'nvmd_view' => $current_view ), remove_query_arg( array( 'nvmd_notice', 'nvmd_msg' ) ) ),
					'format' => '',
					'current' => $page_number,
					'total' => $total_pages,
					'type' => 'list',
					'prev_text' => __( '上一頁', 'neverland-medusa' ),
					'next_text' => __( '下一頁', 'neverland-medusa' ),
				) ) );
				?>
			</nav>
		<?php elseif ( ! empty( $is_curated ) && (int) ( $result['count'] ?? 0 ) > count( $result['products'] ) ) : ?>
			<p class="nvmd-grid-browse-all"><a href="<?php echo esc_url( $catalog_url ); ?>"><?php esc_html_e( '查看全部商品', 'neverland-medusa' ); ?></a></p>
		<?php endif; ?>
	<?php endif; ?>
</div>
