<?php
/**
 * Header mini-cart dropdown content.
 *
 * 2026-08-19：改成照抄 OceanWP 佈景**自己蓋掉的**
 * `oceanwp/woocommerce/cart/mini-cart.php`（不是 WooCommerce 外掛原生的
 * `woocommerce/templates/cart/mini-cart.php`——這個站台的佈景整份覆寫過
 * 了,結構完全不同：每個項目包一層 `.owp-grid-wrap > .owp-grid.thumbnail`
 * + `.owp-grid.content`,移除鈕用絕對定位疊在右上角,不是原生 WC 那種
 * 縮圖/文字/移除鈕都並排的簡單 `<li>`)。第一版沒注意到這個佈景層的覆寫,
 * 直接照抄 WC 外掛原生模板,移除鈕用了外掛版的行內 25px 圓圈,結果套進
 * 這個佈景真正在用的窄版下拉框裡看起來過大——因為原本設計就是「絕對定位
 * 疊在角落」，不是「跟縮圖並排佔一格」。這次照抄佈景檔案裡的真實
 * class/結構，OceanWP 自己的 `woo-mini-cart.css`
 * （`.owp-grid-wrap .owp-grid a.remove` 32px、絕對定位在右上角)才會正確
 * 套用。
 *
 * 移除鈕沿用專案慣例用 `<button type="submit">` 走 POST（不是 WC 原生的
 * 帶 nonce GET 連結),尺寸/定位的 CSS 因此另外在 widget.css 補一條專門
 * 認 `button.neverland-medusa-cart__remove` 的規則，抄同一組數值。
 *
 * Expects in scope (see Neverland_Mini_Cart_Widget::render_endpoint()):
 * - $cart          Medusa cart array, or an error shape.
 * - $cart_url      Real /cart/ page URL.
 * - $checkout_url  Real /checkout/ page URL.
 * - $shop_url      Real shop/product-listing page URL (empty-cart link).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$items = ( empty( $cart['error'] ) && ! empty( $cart['items'] ) && is_array( $cart['items'] ) ) ? $cart['items'] : array();

?>
<?php if ( $items ) : ?>

	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
		<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Cart_Controller::CART_FORM_ACTION ); ?>" />
		<?php
		/**
		 * `$referer = false`: this markup is rendered inside the
		 * nvmd_mini_cart AJAX response, not inline on the page that
		 * displays it — wp_nonce_field()'s default referer field would
		 * capture *that* endpoint's own URL, not the shop/product/etc.
		 * page the visitor is actually on, and handle_cart_form() would
		 * then redirect back to the JSON endpoint instead of the page.
		 * Suppressing it here makes wp_get_referer() fall back to the
		 * real HTTP Referer header, which correctly reflects wherever
		 * this form actually got submitted from.
		 */
		wp_nonce_field( Neverland_Cart_Controller::CART_FORM_ACTION, Neverland_Cart_Controller::CART_FORM_NONCE_FIELD, false );
		?>

		<ul class="woocommerce-mini-cart cart_list product_list_widget">
			<?php foreach ( $items as $item ) : ?>
				<?php
				$title         = $item['product_title'] ?? $item['title'] ?? __( 'Untitled product', 'neverland-medusa' );
				$variant_title = $item['variant_title'] ?? '';
				$quantity      = isset( $item['quantity'] ) ? (int) $item['quantity'] : 0;
				$unit_price    = $item['unit_price'] ?? null;
				$currency_code = $cart['currency_code'] ?? null;
				$line_item_id  = $item['id'] ?? '';
				$thumbnail     = $item['thumbnail'] ?? '';
				$handle        = $item['product_handle'] ?? '';
				$product_url   = $handle ? home_url( '/product/' . rawurlencode( $handle ) . '/' ) : '';
				?>
				<li class="woocommerce-mini-cart-item mini_cart_item">
					<div class="owp-grid-wrap">
						<div class="owp-grid thumbnail">
							<?php if ( $thumbnail ) : ?>
								<?php if ( $product_url ) : ?><a href="<?php echo esc_url( $product_url ); ?>"><?php endif; ?>
								<img src="<?php echo esc_url( $thumbnail ); ?>" alt="<?php echo esc_attr( $title ); ?>" />
								<?php if ( $product_url ) : ?></a><?php endif; ?>
							<?php endif; ?>
						</div>

						<div class="owp-grid content">
							<div>
								<h3>
									<?php if ( $product_url ) : ?>
										<a href="<?php echo esc_url( $product_url ); ?>"><?php echo esc_html( $title ); ?></a>
									<?php else : ?>
										<?php echo esc_html( $title ); ?>
									<?php endif; ?>
								</h3>

								<?php if ( $variant_title && 'Default variant' !== $variant_title ) : ?>
									<dl class="variation">
										<dd><?php echo esc_html( $variant_title ); ?></dd>
									</dl>
								<?php endif; ?>

								<span class="quantity">
									<?php echo esc_html( (string) $quantity ); ?> &times;
									<?php
									$unit_price_html = neverland_medusa_price_html( $unit_price, $currency_code );
									echo $unit_price_html ? $unit_price_html : ''; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- pre-escaped by neverland_medusa_price_html().
									?>
								</span>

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
							</div>
						</div>
					</div>
				</li>
			<?php endforeach; ?>
		</ul>
	</form>

	<p class="woocommerce-mini-cart__total total">
		<strong><?php esc_html_e( '小計:', 'neverland-medusa' ); ?></strong>
		<?php
		$subtotal_html = neverland_medusa_price_html( $cart['item_subtotal'] ?? $cart['subtotal'] ?? null, $cart['currency_code'] ?? null );
		echo $subtotal_html ? $subtotal_html : ''; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- pre-escaped by neverland_medusa_price_html().
		?>
	</p>

	<p class="woocommerce-mini-cart__buttons buttons">
		<a href="<?php echo esc_url( $cart_url ); ?>" class="button wc-forward"><?php esc_html_e( '查看購物車', 'neverland-medusa' ); ?></a>
		<a href="<?php echo esc_url( $checkout_url ); ?>" class="button checkout wc-forward"><?php esc_html_e( '結帳', 'neverland-medusa' ); ?></a>
	</p>

<?php else : ?>

	<p class="woocommerce-mini-cart__empty-message">
		<?php esc_html_e( '購物車目前沒有商品。', 'neverland-medusa' ); ?>
		<a class="owp-cart-shop-link" href="<?php echo esc_url( $shop_url ); ?>"><?php esc_html_e( '加入商品', 'neverland-medusa' ); ?></a>
	</p>

<?php endif; ?>
