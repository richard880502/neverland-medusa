<?php
/**
 * Cart template, used by the [medusa_cart] shortcode.
 *
 * Expects in scope (see Neverland_Cart_Shortcodes::render_cart()):
 * - $cart                 Medusa cart array, or an error shape.
 * - $checkout_url         URL of the page where [medusa_checkout] is placed.
 * - $notice / $notice_msg Set from the ?nvmd_notice=/?nvmd_msg= redirect args.
 * - $shipping_options     Medusa shipping options for this cart (empty cart → []).
 * - $cross_sell_products  Medusa products for the "您可能對此有興趣" block.
 *
 * Rebuilt (2026-08-17) to reuse WooCommerce's own front-end CSS classes
 * wherever possible — WooCommerce stays active during the bridge period
 * (see PRODUCTION_MIGRATION_GUIDE.md 6.1), so its real
 * `.woocommerce-cart-form` / `.product-quantity` / `.cart_totals` etc.
 * styling is already loaded on every page. Matching that structure means
 * the theme styles this for free, the same trick class-checkout-assets.php
 * already uses for the checkout page. See PRODUCTION_MIGRATION_GUIDE.md
 * §6.2 for the specific structural liberties taken (single shared cart
 * form instead of WooCommerce's own AJAX-driven one; category-based
 * cross-sells instead of the never-migrated manual product relations;
 * shipping calculator is visual-only).
 *
 * The root `.woocommerce` class matters, not just decoration: OceanWP's
 * own cart layout rules (`.woocommerce .cart-collaterals .cart_totals`,
 * `.woocommerce .cart-collaterals .cross-sells`, the `td.actions .coupon`
 * float pairing, etc.) are all written with `.woocommerce` as a required
 * ancestor. Without it those selectors simply never match and the page
 * falls back to unstyled block flow — this was the main cause of the
 * 2026-08-18 "功能正常但版面跟正式站不一樣" report. `<body>` already gets
 * `woocommerce-cart` from core (this page is still WooCommerce's
 * registered cart page), so adding the wrapper div here is the only
 * missing piece.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

?>
<div class="woocommerce neverland-medusa-cart">

	<?php if ( 'coupon_applied' === $notice ) : ?>
		<p class="woocommerce-message"><?php esc_html_e( '折價券套用成功。', 'neverland-medusa' ); ?></p>
	<?php elseif ( 'coupon_removed' === $notice ) : ?>
		<p class="woocommerce-message"><?php esc_html_e( '已移除折價券。', 'neverland-medusa' ); ?></p>
	<?php elseif ( 'shipping_updated' === $notice ) : ?>
		<p class="woocommerce-message"><?php esc_html_e( '已更新運送方式。', 'neverland-medusa' ); ?></p>
	<?php elseif ( 'removed' === $notice ) : ?>
		<p class="woocommerce-message"><?php esc_html_e( '已從購物車移除。', 'neverland-medusa' ); ?></p>
	<?php elseif ( 'updated' === $notice ) : ?>
		<p class="woocommerce-message"><?php esc_html_e( '購物車已更新。', 'neverland-medusa' ); ?></p>
	<?php elseif ( 'error' === $notice && $notice_msg ) : ?>
		<p class="woocommerce-error"><?php echo esc_html( $notice_msg ); ?></p>
	<?php endif; ?>

	<?php if ( ! empty( $cart['error'] ) ) : ?>

		<p class="woocommerce-error">
			<?php
			echo esc_html(
				sprintf(
					/* translators: %s: error message from the Medusa API client */
					__( '無法讀取購物車：%s', 'neverland-medusa' ),
					$cart['message'] ?? __( 'unknown error', 'neverland-medusa' )
				)
			);
			?>
		</p>

	<?php elseif ( empty( $cart['items'] ) || ! is_array( $cart['items'] ) ) : ?>

		<p class="cart-empty woocommerce-info"><?php esc_html_e( '購物車目前是空的。', 'neverland-medusa' ); ?></p>

	<?php else : ?>

		<form class="woocommerce-cart-form" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Cart_Controller::CART_FORM_ACTION ); ?>" />
			<?php wp_nonce_field( Neverland_Cart_Controller::CART_FORM_ACTION, Neverland_Cart_Controller::CART_FORM_NONCE_FIELD ); ?>

			<table class="shop_table shop_table_responsive cart woocommerce-cart-form__contents" cellspacing="0">
				<thead>
					<tr>
						<th scope="col" class="product-remove"><span class="screen-reader-text"><?php esc_html_e( '移除商品', 'neverland-medusa' ); ?></span></th>
						<th scope="col" class="product-thumbnail"><span class="screen-reader-text"><?php esc_html_e( '縮圖圖片', 'neverland-medusa' ); ?></span></th>
						<th scope="col" class="product-name"><?php esc_html_e( '商品', 'neverland-medusa' ); ?></th>
						<th scope="col" class="product-price"><?php esc_html_e( '價格', 'neverland-medusa' ); ?></th>
						<th scope="col" class="product-quantity"><?php esc_html_e( '數量', 'neverland-medusa' ); ?></th>
						<th scope="col" class="product-subtotal"><?php esc_html_e( '小計', 'neverland-medusa' ); ?></th>
					</tr>
				</thead>
				<tbody>
					<?php foreach ( $cart['items'] as $item ) : ?>
						<?php
						$title         = $item['product_title'] ?? $item['title'] ?? __( 'Untitled product', 'neverland-medusa' );
						$variant_title = $item['variant_title'] ?? '';
						$quantity      = isset( $item['quantity'] ) ? (int) $item['quantity'] : 0;
						$unit_price    = $item['unit_price'] ?? null;
						$currency_code = $cart['currency_code'] ?? null;
						$line_total    = ( null !== $unit_price ) ? $unit_price * $quantity : null;
						$line_item_id  = $item['id'] ?? '';
						$thumbnail     = $item['thumbnail'] ?? '';
						$handle        = $item['product_handle'] ?? '';
						$product_url   = $handle ? home_url( '/product/' . rawurlencode( $handle ) . '/' ) : '';
						?>
						<tr class="woocommerce-cart-form__cart-item cart_item">

							<td class="product-remove">
								<?php if ( $line_item_id ) : ?>
									<button
										type="submit"
										name="nvmd_remove_line_item"
										value="<?php echo esc_attr( $line_item_id ); ?>"
										class="remove neverland-medusa-cart__remove"
										aria-label="<?php echo esc_attr( sprintf(
											/* translators: %s: product title */
											__( '移除「%s」', 'neverland-medusa' ),
											$title
										) ); ?>"
									>&times;</button>
								<?php endif; ?>
							</td>

							<td class="product-thumbnail">
								<?php if ( $thumbnail ) : ?>
									<?php if ( $product_url ) : ?><a href="<?php echo esc_url( $product_url ); ?>"><?php endif; ?>
									<img src="<?php echo esc_url( $thumbnail ); ?>" alt="<?php echo esc_attr( $title ); ?>" />
									<?php if ( $product_url ) : ?></a><?php endif; ?>
								<?php endif; ?>
							</td>

							<td class="product-name" data-title="<?php esc_attr_e( '商品', 'neverland-medusa' ); ?>">
								<?php if ( $product_url ) : ?>
									<a href="<?php echo esc_url( $product_url ); ?>"><?php echo esc_html( $title ); ?></a>
								<?php else : ?>
									<?php echo esc_html( $title ); ?>
								<?php endif; ?>
								<?php if ( $variant_title && 'Default variant' !== $variant_title ) : ?>
									<br /><small><?php echo esc_html( $variant_title ); ?></small>
								<?php endif; ?>
							</td>

							<td class="product-price" data-title="<?php esc_attr_e( '價格', 'neverland-medusa' ); ?>">
								<?php
								$unit_price_html = neverland_medusa_price_html( $unit_price, $currency_code );
								echo $unit_price_html ? $unit_price_html : esc_html__( 'N/A', 'neverland-medusa' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- pre-escaped by neverland_medusa_price_html().
								?>
							</td>

							<td class="product-quantity" data-title="<?php esc_attr_e( '數量', 'neverland-medusa' ); ?>">
								<div class="quantity">
									<label class="screen-reader-text" for="quantity_<?php echo esc_attr( $line_item_id ); ?>">
										<?php echo esc_html( $title ); ?> <?php esc_html_e( '數量', 'neverland-medusa' ); ?>
									</label>
									<input
										type="number"
										id="quantity_<?php echo esc_attr( $line_item_id ); ?>"
										class="input-text qty text"
										name="cart[<?php echo esc_attr( $line_item_id ); ?>][qty]"
										value="<?php echo esc_attr( $quantity ); ?>"
										min="0"
										step="1"
										inputmode="numeric"
									/>
								</div>
							</td>

							<td class="product-subtotal" data-title="<?php esc_attr_e( '小計', 'neverland-medusa' ); ?>">
								<?php
								$line_total_html = neverland_medusa_price_html( $line_total, $currency_code );
								echo $line_total_html ? $line_total_html : esc_html__( 'N/A', 'neverland-medusa' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- pre-escaped by neverland_medusa_price_html().
								?>
							</td>
						</tr>
					<?php endforeach; ?>

					<?php
					// 折價券輸入＋「更新購物車」按鈕故意放進這個 colspan=6 的
					// td.actions，跟真正 WooCommerce 的表格結構一致——OceanWP的
					// `td.actions .coupon{float:left}` / `button[name=update_cart]
					// {float:right}` 兩條並排樣式明確認這個位置，放在 table 外面
					// 兩條規則都不會生效（2026-08-18 版面比對發現的問題）。
					?>
					<tr>
						<td colspan="6" class="actions">

							<?php if ( ! empty( $cart['promotions'] ) ) : ?>
								<ul class="neverland-medusa-cart__coupons">
									<?php foreach ( $cart['promotions'] as $promotion ) : ?>
										<?php $code = $promotion['code'] ?? ''; ?>
										<?php if ( '' === $code ) { continue; } ?>
										<li>
											<?php
											echo esc_html(
												sprintf(
													/* translators: %s: applied coupon code */
													__( '已套用折價券：%s', 'neverland-medusa' ),
													$code
												)
											);
											?>
											<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="neverland-medusa-cart__remove-coupon-form">
												<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Cart_Controller::REMOVE_COUPON_ACTION ); ?>" />
												<input type="hidden" name="code" value="<?php echo esc_attr( $code ); ?>" />
												<?php wp_nonce_field( Neverland_Cart_Controller::REMOVE_COUPON_ACTION, Neverland_Cart_Controller::REMOVE_COUPON_NONCE_FIELD ); ?>
												<button type="submit" class="neverland-medusa-cart__remove-coupon"><?php esc_html_e( '移除', 'neverland-medusa' ); ?></button>
											</form>
										</li>
									<?php endforeach; ?>
								</ul>
							<?php endif; ?>

							<div class="coupon">
								<label for="coupon_code" class="screen-reader-text"><?php esc_html_e( '折價券:', 'neverland-medusa' ); ?></label>
								<input type="text" name="coupon_code" class="input-text" id="coupon_code" value="" placeholder="<?php esc_attr_e( '折價券', 'neverland-medusa' ); ?>" />
								<button type="submit" class="button" name="nvmd_apply_coupon" value="<?php esc_attr_e( '使用折價券', 'neverland-medusa' ); ?>"><?php esc_html_e( '使用折價券', 'neverland-medusa' ); ?></button>
							</div>

							<button type="submit" class="button" name="update_cart" value="<?php esc_attr_e( '更新購物車', 'neverland-medusa' ); ?>"><?php esc_html_e( '更新購物車', 'neverland-medusa' ); ?></button>

						</td>
					</tr>
				</tbody>
			</table>

		</form>

		<div class="cart-collaterals">
			<div class="cart_totals">

				<h2><?php esc_html_e( '購物車總計', 'neverland-medusa' ); ?></h2>

				<table cellspacing="0" class="shop_table shop_table_responsive">
					<tbody>
						<tr class="cart-subtotal">
							<th><?php esc_html_e( '小計', 'neverland-medusa' ); ?></th>
							<td data-title="<?php esc_attr_e( '小計', 'neverland-medusa' ); ?>">
								<?php
								$subtotal_html = neverland_medusa_price_html( $cart['item_subtotal'] ?? $cart['subtotal'] ?? null, $cart['currency_code'] ?? null );
								echo $subtotal_html ? $subtotal_html : esc_html__( 'N/A', 'neverland-medusa' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
								?>
							</td>
						</tr>

						<?php if ( ! empty( $cart['discount_total'] ) ) : ?>
							<tr class="cart-discount-total">
								<th><?php esc_html_e( '折扣', 'neverland-medusa' ); ?></th>
								<td data-title="<?php esc_attr_e( '折扣', 'neverland-medusa' ); ?>">
									&minus;<?php
									$discount_html = neverland_medusa_price_html( $cart['discount_total'], $cart['currency_code'] ?? null );
									echo $discount_html ? $discount_html : ''; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
									?>
								</td>
							</tr>
						<?php endif; ?>

						<tr class="woocommerce-shipping-totals shipping">
							<th><?php esc_html_e( '貨件', 'neverland-medusa' ); ?></th>
							<td data-title="<?php esc_attr_e( '貨件', 'neverland-medusa' ); ?>">
								<?php if ( $shipping_options ) : ?>
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="neverland-medusa-cart__shipping-form">
										<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Cart_Controller::SELECT_SHIPPING_ACTION ); ?>" />
										<?php wp_nonce_field( Neverland_Cart_Controller::SELECT_SHIPPING_ACTION, Neverland_Cart_Controller::SELECT_SHIPPING_NONCE_FIELD ); ?>

										<ul id="shipping_method" class="woocommerce-shipping-methods">
											<?php
											// 目前選的方式：購物車已經選過就用那個 id；還沒選過（新購物車）
											// 就預設選第一個，跟真正 WooCommerce 一致的行為。
											$selected_shipping_id = null;
											foreach ( $cart['shipping_methods'] ?? array() as $method ) {
												$selected_shipping_id = $method['shipping_option_id'] ?? null;
												break;
											}
											if ( null === $selected_shipping_id && ! empty( $shipping_options[0]['id'] ) ) {
												$selected_shipping_id = $shipping_options[0]['id'];
											}
											?>
											<?php foreach ( $shipping_options as $option ) : ?>
												<?php $option_id = $option['id'] ?? ''; ?>
												<?php if ( ! $option_id ) { continue; } ?>
												<li>
													<input
														type="radio"
														name="shipping_option_id"
														id="shipping_option_<?php echo esc_attr( $option_id ); ?>"
														value="<?php echo esc_attr( $option_id ); ?>"
														class="shipping_method"
														<?php checked( $selected_shipping_id, $option_id ); ?>
													/>
													<label for="shipping_option_<?php echo esc_attr( $option_id ); ?>">
														<?php echo esc_html( $option['name'] ?? '' ); ?>:
														<?php
														$option_price_html = neverland_medusa_price_html( $option['amount'] ?? null, $cart['currency_code'] ?? null );
														echo $option_price_html ? $option_price_html : ''; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
														?>
													</label>
												</li>
											<?php endforeach; ?>
										</ul>

										<?php
										// 選了不同貨運方式就直接送出表單重新計算（見 assets/js/checkout.js
										// 的 initCartShippingAutoSubmit()），跟正式站 AJAX 即時更新的體驗一致，
										// 不需要額外按一次「更新」。JS 關閉時用 <noscript> 的按鈕當退路。
										?>
										<noscript>
											<p><button type="submit" class="button"><?php esc_html_e( '更新運送方式', 'neverland-medusa' ); ?></button></p>
										</noscript>
									</form>

									<?php
									// 純視覺重現：正式站運費是固定費率、不分地址，展開這個表單
									// 不會真的改變運費——見 PRODUCTION_MIGRATION_GUIDE.md §6.2。
									?>
									<details class="neverland-medusa-cart__shipping-calculator">
										<summary class="shipping-calculator-button"><?php esc_html_e( '計算運費', 'neverland-medusa' ); ?></summary>
										<div class="shipping-calculator-form">
											<p class="form-row form-row-wide">
												<label><?php esc_html_e( '國家/地區', 'neverland-medusa' ); ?></label>
												<select disabled>
													<option selected><?php esc_html_e( '台灣', 'neverland-medusa' ); ?></option>
												</select>
											</p>
											<p class="form-row form-row-wide">
												<label><?php esc_html_e( '縣 / 市', 'neverland-medusa' ); ?></label>
												<input type="text" class="input-text" disabled />
											</p>
											<p class="form-row form-row-wide">
												<label><?php esc_html_e( '城市', 'neverland-medusa' ); ?></label>
												<input type="text" class="input-text" disabled />
											</p>
											<p class="form-row form-row-wide">
												<label><?php esc_html_e( '郵遞區號', 'neverland-medusa' ); ?></label>
												<input type="text" class="input-text" disabled />
											</p>
											<p class="neverland-medusa-checkout__note"><?php esc_html_e( '運費依所選貨件方式為準，不因地址而變動。', 'neverland-medusa' ); ?></p>
										</div>
									</details>
								<?php else : ?>
									<p><?php esc_html_e( '目前沒有可用的運送方式。', 'neverland-medusa' ); ?></p>
								<?php endif; ?>
							</td>
						</tr>

						<tr class="order-total">
							<th><?php esc_html_e( '總計', 'neverland-medusa' ); ?></th>
							<td data-title="<?php esc_attr_e( '總計', 'neverland-medusa' ); ?>">
								<strong>
									<?php
									$total_html = neverland_medusa_price_html( $cart['total'] ?? null, $cart['currency_code'] ?? null );
									echo $total_html ? $total_html : esc_html__( 'N/A', 'neverland-medusa' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
									?>
								</strong>
							</td>
						</tr>
					</tbody>
				</table>

				<div class="wc-proceed-to-checkout">
					<a class="checkout-button button alt wc-forward" href="<?php echo esc_url( $checkout_url ); ?>">
						<?php esc_html_e( '前往結帳', 'neverland-medusa' ); ?>
					</a>
				</div>

			</div>

			<?php if ( $cross_sell_products ) : ?>
			<div class="cross-sells">
				<h2><?php esc_html_e( '您可能對此有興趣…', 'neverland-medusa' ); ?></h2>
				<ul class="nvmd-product-grid">
					<?php foreach ( $cross_sell_products as $product ) : ?>
						<?php include NEVERLAND_MEDUSA_PATH . 'templates/partials/product-card.php'; ?>
					<?php endforeach; ?>
				</ul>
			</div>
		<?php endif; ?>

		</div>

	<?php endif; ?>
</div>
