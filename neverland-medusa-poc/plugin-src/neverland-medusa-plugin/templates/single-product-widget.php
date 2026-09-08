<?php
/**
 * Single product widget template, used by Neverland_Medusa_Single_Product_Widget.
 *
 * Expects a `$product` variable in scope, which may be:
 * - a Medusa product array (from /store/products, includes `options` and
 *   `variants[].options` — see Neverland_Medusa_Client::get_product_by_handle()), or
 * - null (no product selected in the widget's Product control, or not found), or
 * - an error shape: ['error' => true, 'message' => '...'].
 *
 * Unlike templates/single-product.php (the read-only Phase 1 shortcode
 * template), this one adds a variant/option selector and an "Add to cart"
 * form, posting to admin-post.php via the same Neverland_Cart_Controller
 * flow already used by templates/product-grid.php (same field names:
 * `variant_id`, `quantity`, plus its nonce field).
 *
 * When the product has one or more options (e.g. "Size"), a <select> per
 * option is rendered and assets/js/single-product.js swaps the hidden
 * `variant_id` field + displayed price to match the selected combination,
 * using a variant map ({sorted option-value ids} => {variant id, price})
 * embedded as a data attribute.
 *
 * Matching production's real WooCommerce behavior (2026-08-19): each
 * <select> defaults to a "請選取一個選項" placeholder rather than a
 * pre-selected size, and single-product.js disables the add-to-cart/buy-now
 * buttons until every option has a real selection. This is JS-driven, not
 * server-rendered — the hidden `variant_id` input's server-rendered default
 * value is still the product's first variant, and the buttons are not
 * server-rendered as disabled, so the form still works exactly as before
 * with JS disabled (submits the first variant), same as always. The
 * placeholder-vs-preselected difference is purely visual without JS, since
 * the <select> itself has no `name` attribute and was never part of the
 * form submission either way.
 *
 * An optional `$nvmd_quick_view_mode` boolean (default false) is checked by
 * this template when set. Quick View (includes/class-quick-view.php)
 * includes this exact same template for its modal content, matching
 * WooCommerce's own Quick View scope: gallery + buy-box summary only, no
 * prev/next navigation, no description/info tabs, no related products.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// neverland_medusa_build_variant_map() lives in includes/functions.php,
// loaded on every request well before any widget template — the
// function_exists()-guarded duplicate that used to live here (pre-2026-09-08)
// never actually ran and had drifted out of sync (missing the `sold_out` key
// the shared version now includes), so it was removed rather than kept as
// dead code.
?>
<div class="neverland-medusa-single-product">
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

	<?php if ( ! empty( $product['error'] ) ) : ?>

		<p class="neverland-medusa-error">
			<?php
			echo esc_html(
				sprintf(
					/* translators: %s: error message from the Medusa API client */
					__( 'Could not load product: %s', 'neverland-medusa' ),
					$product['message'] ?? __( 'unknown error', 'neverland-medusa' )
				)
			);
			?>
		</p>

	<?php elseif ( empty( $product ) || ! is_array( $product ) ) : ?>

		<p class="neverland-medusa-error"><?php esc_html_e( 'Please select a product in the widget settings.', 'neverland-medusa' ); ?></p>

	<?php else : ?>

		<?php
		$title          = $product['title'] ?? __( 'Untitled product', 'neverland-medusa' );
		$description    = $product['description'] ?? '';
			$thumbnail      = $product['thumbnail'] ?? '';
			$images         = ! empty( $product['images'] ) && is_array( $product['images'] ) ? $product['images'] : array();
			$description_html = $product['metadata']['description_html'] ?? '';
			if ( empty( $images ) && $thumbnail ) {
				$images = array( array( 'url' => $thumbnail ) );
			}
		$product_options = ! empty( $product['options'] ) && is_array( $product['options'] ) ? $product['options'] : array();

			$default_variant = ! empty( $product['variants'][0] ) ? $product['variants'][0] : null;
			$default_price   = $default_variant ? neverland_medusa_format_price( $default_variant ) : null;
			$categories      = ! empty( $product['categories'] ) && is_array( $product['categories'] ) ? $product['categories'] : array();

			// 已售完政策（跟使用者確認過）：庫存數字抓不到（沒開追蹤）或
			// 確定是 0，都當已售完——見 includes/functions.php 的
			// neverland_medusa_is_variant_sold_out() 說明。整個商品要所有
			// 規格都賣完才整個鎖住；只要還有一個規格買得到，表單照常顯示，
			// 剩下的交給下面的 <option disabled> 跟 single-product.js 的
			// updateForSelection() 逐一擋。
			$product_sold_out = neverland_medusa_is_product_sold_out( $product );

		$variant_map      = neverland_medusa_build_variant_map( $product );
		$field_uid        = ! empty( $product['id'] ) ? sanitize_html_class( $product['id'] ) : uniqid( 'nvmd_', false );

		// 一個規格值（例如「M」）只要還有任何一個包含它的組合買得到，就不
		// 該把這個 <option> 整個鎖住——鎖住哪個「組合」是 JS
		// updateForSelection() 靠 $variant_map 裡每個組合各自的 sold_out
		// 決定的，這裡只負責「這個尺寸/顏色本身是不是所有組合都賣完了」
		// 這個比較粗略但安全的提示（多維度規格——例如同時有顏色又有尺寸
		// ——無法只看單一維度就精準判斷某個組合，真正擋下購買的還是
		// updateForSelection()）。
		$available_option_value_ids = array();
		foreach ( $product['variants'] ?? array() as $variant ) {
			if ( neverland_medusa_is_variant_sold_out( $variant ) ) {
				continue;
			}
			foreach ( $variant['options'] ?? array() as $option_value ) {
				if ( ! empty( $option_value['id'] ) ) {
					$available_option_value_ids[ $option_value['id'] ] = true;
				}
			}
		}
		?>
			<div class="nvmd-product-single" data-nvmd-variant-map="<?php echo esc_attr( wp_json_encode( $variant_map ) ); ?>">
				<?php if ( empty( $nvmd_quick_view_mode ) && ( ! empty( $product_neighbors['previous'] ) || ! empty( $product_neighbors['next'] ) ) ) : ?>
					<nav class="nvmd-product-single__navigation" aria-label="<?php esc_attr_e( '商品導覽', 'neverland-medusa' ); ?>">
						<?php foreach ( array( 'previous' => '‹', 'next' => '›' ) as $direction => $symbol ) : ?>
							<?php $neighbor = $product_neighbors[ $direction ] ?? null; if ( empty( $neighbor['handle'] ) ) { continue; } ?>
							<a href="<?php echo esc_url( home_url( '/product/' . rawurlencode( $neighbor['handle'] ) . '/' ) ); ?>" aria-label="<?php echo esc_attr( $neighbor['title'] ?? '' ); ?>"><?php echo esc_html( $symbol ); ?></a>
						<?php endforeach; ?>
					</nav>
				<?php endif; ?>

				<div class="nvmd-product-single__gallery">
					<?php if ( ! empty( $images ) ) : ?>
						<?php $first_image = $images[0]['url'] ?? $thumbnail; ?>
						<a class="nvmd-product-single__main-image-link" href="<?php echo esc_url( $first_image ); ?>" data-elementor-open-lightbox="no"><img class="nvmd-product-single__main-image" src="<?php echo esc_url( $first_image ); ?>" alt="<?php echo esc_attr( $title ); ?>" /></a>
						<?php if ( count( $images ) > 1 ) : ?>
							<button type="button" class="nvmd-product-single__gallery-nav nvmd-product-single__gallery-nav--previous" data-nvmd-gallery-nav="previous" aria-label="<?php esc_attr_e( '上一張圖片', 'neverland-medusa' ); ?>">‹</button>
							<button type="button" class="nvmd-product-single__gallery-nav nvmd-product-single__gallery-nav--next" data-nvmd-gallery-nav="next" aria-label="<?php esc_attr_e( '下一張圖片', 'neverland-medusa' ); ?>">›</button>
							<div class="nvmd-product-single__thumbnails<?php echo ! empty( $nvmd_quick_view_mode ) ? ' nvmd-product-single__thumbnails--dots' : ''; ?>"><?php foreach ( $images as $image_index => $image ) : ?><?php $image_url = $image['url'] ?? ''; if ( ! $image_url ) { continue; } ?><button type="button" class="nvmd-product-single__thumbnail<?php echo 0 === $image_index ? ' is-active' : ''; ?>" data-nvmd-gallery-image="<?php echo esc_attr( $image_url ); ?>" aria-label="<?php echo esc_attr( sprintf( /* translators: %d: image position number */ __( '第 %d 張圖片', 'neverland-medusa' ), $image_index + 1 ) ); ?>"><?php if ( empty( $nvmd_quick_view_mode ) ) : ?><img src="<?php echo esc_url( $image_url ); ?>" alt="" loading="lazy" /><?php endif; ?></button><?php endforeach; ?></div>
						<?php endif; ?>
					<?php else : ?>
					<div class="neverland-medusa-card__image-placeholder"></div>
					<?php endif; ?>
				</div>

			<div class="nvmd-product-single__summary">
				<h2 class="nvmd-product-single__title"><?php echo esc_html( $title ); ?></h2>
				<p class="nvmd-product-single__price" data-nvmd-price>
					<?php echo $default_price ? esc_html( $default_price ) : esc_html__( 'Price unavailable', 'neverland-medusa' ); ?>
				</p>

					<?php if ( $description ) : ?><p class="nvmd-product-single__notice">{官網滿2000免運加贈品牌吊飾}</p><?php endif; ?>

				<?php if ( $product_sold_out ) : ?>
					<p class="nvmd-product-single__sold-out"><?php esc_html_e( '已售完', 'neverland-medusa' ); ?></p>
				<?php elseif ( $default_variant && ! empty( $default_variant['id'] ) ) : ?>
					<form class="nvmd-product-single__form" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
						<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Cart_Controller::ADD_TO_CART_ACTION ); ?>" />
						<input
							type="hidden"
							name="variant_id"
							value="<?php echo esc_attr( $default_variant['id'] ); ?>"
							data-nvmd-variant-input
						/>
						<?php wp_nonce_field( Neverland_Cart_Controller::ADD_TO_CART_ACTION, Neverland_Cart_Controller::ADD_TO_CART_NONCE_FIELD ); ?>

						<?php
						$visible_options = array_filter(
							$product_options,
							function ( $option ) {
								return ! empty( $option['values'] ) && is_array( $option['values'] );
							}
						);
						?>
						<?php if ( ! empty( $visible_options ) ) : ?>
							<table class="nvmd-product-single__variations" cellspacing="0" role="presentation">
								<tbody>
									<?php foreach ( $visible_options as $option ) : ?>
										<?php
										$option_id     = $option['id'] ?? '';
										$option_title  = $option['title'] ?? __( 'Option', 'neverland-medusa' );
										$option_values = $option['values'];
										?>
										<tr>
											<td class="label">
												<label for="nvmd_option_<?php echo esc_attr( $field_uid . '_' . $option_id ); ?>">
													<?php echo esc_html( $option_title ); ?>
												</label>
											</td>
											<td class="value">
												<select
													id="nvmd_option_<?php echo esc_attr( $field_uid . '_' . $option_id ); ?>"
													data-nvmd-option-select
												>
													<option value="" selected>
														<?php esc_html_e( '請選取一個選項', 'neverland-medusa' ); ?>
													</option>
													<?php foreach ( $option_values as $option_value ) : ?>
														<?php
													$value_id   = $option_value['id'] ?? '';
													$value_text = $option_value['value'] ?? '';

													if ( '' === $value_id ) {
														continue;
													}

													$value_available = isset( $available_option_value_ids[ $value_id ] );
													?>
													<option value="<?php echo esc_attr( $value_id ); ?>" <?php disabled( ! $value_available ); ?>>
														<?php echo esc_html( $value_available ? $value_text : sprintf(
															/* translators: %s: option value, e.g. a size like "M" */
															__( '%s（已售完）', 'neverland-medusa' ),
															$value_text
														) ); ?>
													</option>
													<?php endforeach; ?>
												</select>
											</td>
										</tr>
									<?php endforeach; ?>
								</tbody>
							</table>
						<?php endif; ?>

						<div class="nvmd-product-single__quantity">
							<button type="button" class="nvmd-product-single__qty-step nvmd-product-single__qty-step--minus" data-nvmd-qty-step="-1" aria-label="<?php esc_attr_e( '減少數量', 'neverland-medusa' ); ?>">&minus;</button>
							<label class="screen-reader-text" for="nvmd_qty_<?php echo esc_attr( $field_uid ); ?>">
								<?php esc_html_e( '數量', 'neverland-medusa' ); ?>
							</label>
							<input
								type="number"
								id="nvmd_qty_<?php echo esc_attr( $field_uid ); ?>"
								name="quantity"
								value="1"
								min="1"
								step="1"
								data-nvmd-qty-input
							/>
							<button type="button" class="nvmd-product-single__qty-step nvmd-product-single__qty-step--plus" data-nvmd-qty-step="1" aria-label="<?php esc_attr_e( '增加數量', 'neverland-medusa' ); ?>">+</button>
						</div>

							<button type="submit" class="nvmd-product-single__add-to-cart" data-nvmd-add-to-cart-button>
								<?php esc_html_e( '加入購物車', 'neverland-medusa' ); ?>
							</button>
							<button type="submit" name="nvmd_buy_now" value="1" class="nvmd-product-single__buy-now" data-nvmd-buy-now-button>
								<?php esc_html_e( '立即結帳', 'neverland-medusa' ); ?>
							</button>
					</form>
				<?php else : ?>
					<p class="neverland-medusa-error"><?php esc_html_e( 'This product has no purchasable variant.', 'neverland-medusa' ); ?></p>
				<?php endif; ?>
				<div class="nvmd-product-single__meta">
					<?php if ( ! empty( $default_variant['sku'] ) ) : ?><span><?php esc_html_e( '貨號：', 'neverland-medusa' ); ?><?php echo esc_html( $default_variant['sku'] ); ?></span><?php endif; ?>
					<?php if ( ! empty( $categories ) ) : ?><span><?php esc_html_e( '分類：', 'neverland-medusa' ); ?><?php echo esc_html( implode( '、', wp_list_pluck( $categories, 'name' ) ) ); ?></span><?php endif; ?>
				</div>
				</div>
			</div>
			<?php if ( empty( $nvmd_quick_view_mode ) ) : ?>
			<div class="nvmd-product-single__tabs"><button type="button" class="nvmd-product-single__tab is-active" data-nvmd-tab="description">描述</button><button type="button" class="nvmd-product-single__tab" data-nvmd-tab="information">額外資訊</button><div class="nvmd-product-single__tab-panel is-active" data-nvmd-tab-panel="description"><?php if ( $description_html ) : ?><?php echo wp_kses_post( $description_html ); ?><?php else : ?><p><?php echo nl2br( esc_html( $description ) ); ?></p><?php endif; ?></div><div class="nvmd-product-single__tab-panel" data-nvmd-tab-panel="information"><table><tbody><?php foreach ( $product_options as $option ) : ?><tr><th><?php echo esc_html( $option['title'] ?? '' ); ?></th><td><?php echo esc_html( implode( ', ', wp_list_pluck( $option['values'] ?? array(), 'value' ) ) ); ?></td></tr><?php endforeach; ?></tbody></table></div></div>
			<?php endif; ?>

		<?php if ( empty( $nvmd_quick_view_mode ) && ! empty( $related_products ) ) : ?>
			<div class="neverland-medusa-related-products">
				<h2><?php esc_html_e( '相關商品', 'neverland-medusa' ); ?></h2>
				<ul class="nvmd-product-grid">
					<?php foreach ( $related_products as $product ) : ?>
						<?php include NEVERLAND_MEDUSA_PATH . 'templates/partials/product-card.php'; ?>
					<?php endforeach; ?>
				</ul>
			</div>
		<?php endif; ?>

	<?php endif; ?>
</div>
