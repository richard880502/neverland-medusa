<?php
/**
 * Order confirmation template, used by the [medusa_checkout] shortcode in
 * two situations (see Neverland_Cart_Shortcodes::render_checkout()):
 *
 * - ECPay's OrderResultURL POSTs the customer's browser here after payment
 *   (render_ecpay_order_result() resolves MerchantTradeNo -> order via the
 *   Medusa backend).
 * - `?nvmd_order=<id>` is present in the URL (order id already known).
 *
 * Expects in scope:
 * - $order                  Medusa order summary array, or null if not
 *                           (yet) found. Whitelisted fields only — see
 *                           EcpayOrderSummaryView on the Medusa side.
 * - $order_pending_message  Non-null when the order isn't found *yet*
 *                           because ECPay's ReturnURL (the server-to-server
 *                           callback that actually creates the order)
 *                           hasn't finished processing — a real race
 *                           condition, not an error. Null otherwise.
 * - $order_failed_message   Non-null when ECPay has already confirmed the
 *                           payment failed (2026-08-18) — distinct from
 *                           pending: refreshing will never resolve this one,
 *                           so the customer needs a clear message and a way
 *                           back to checkout, not "please refresh". Null
 *                           otherwise.
 * - $retry_checkout_url     Always set alongside $order_failed_message —
 *                           where the "重新結帳" link should point. The cart
 *                           cookie is deliberately kept on a failed payment
 *                           (see handle_checkout()), so this just re-enters
 *                           checkout with the same cart, no need to re-add
 *                           items.
 * - $order_error_message    Non-null on an actual lookup failure (bad order
 *                           id, backend unreachable, etc). Null otherwise.
 *
 * Exactly one of $order / $order_pending_message / $order_failed_message /
 * $order_error_message is set at a time.
 *
 * Markup deliberately reuses WooCommerce's own thank-you page class names
 * (`.woocommerce-order`, `.woocommerce-order-overview`,
 * `.woocommerce-thankyou-order-received-text`,
 * `.woocommerce-table--order-details.shop_table`, …) — same reasoning as
 * templates/checkout-form.php: OceanWP's bundled WooCommerce styles already
 * target these selectors, so reusing them gets a consistent look for free
 * instead of hand-rolling CSS.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

?>
<div class="woocommerce neverland-medusa-order-confirmation woocommerce-order">

	<?php if ( $order_error_message ) : ?>

		<p class="woocommerce-error" role="alert">
			<?php
			echo esc_html(
				sprintf(
					/* translators: %s: error message from the Medusa API client */
					__( '找不到這筆訂單：%s', 'neverland-medusa' ),
					$order_error_message
				)
			);
			?>
		</p>

	<?php elseif ( $order_failed_message ) : ?>

		<p class="woocommerce-error" role="alert">
			<?php echo esc_html( $order_failed_message ); ?>
		</p>

		<p>
			<a class="button wc-forward" href="<?php echo esc_url( $retry_checkout_url ); ?>">
				<?php esc_html_e( '重新結帳', 'neverland-medusa' ); ?>
			</a>
		</p>

	<?php elseif ( $order_pending_message ) : ?>

		<p class="woocommerce-info" role="status">
			<?php echo esc_html( $order_pending_message ); ?>
		</p>

	<?php elseif ( $order ) : ?>

		<?php
		// 訂單找得到不代表已經付款完成——ATM／CVS／超商條碼這類非同步付款
		// 方式取號成功時就會提早建立訂單（後台顯示「待付款」），要看
		// payment_status 才知道客人是不是真的已經繳費，不能只看「有訂單」
		// 就顯示「感謝購物」。見 Medusa 端 order-lookup.ts 的 EcpayOrderSummaryView。
		$is_awaiting_payment = 'awaiting' === ( $order['payment_status'] ?? '' );
		$payment_info        = $order['payment_info'] ?? null;
		?>

		<?php if ( $is_awaiting_payment ) : ?>

			<p class="woocommerce-notice woocommerce-notice--info woocommerce-thankyou-order-received-text">
				<?php esc_html_e( '訂單已成立，只差最後一步——請於期限內完成付款。', 'neverland-medusa' ); ?>
			</p>

			<?php if ( $payment_info ) : ?>
				<?php
				$method      = strtoupper( (string) ( $payment_info['method'] ?? '' ) );
				$expire_date = $payment_info['expire_date'] ?? null;
				?>
				<div class="neverland-medusa-order-confirmation__payment-info">
					<?php if ( 'ATM' === $method ) : ?>
						<p>
							<?php esc_html_e( '銀行代碼：', 'neverland-medusa' ); ?>
							<strong><?php echo esc_html( $payment_info['bank_code'] ?? '-' ); ?></strong>
						</p>
						<p>
							<?php esc_html_e( '轉帳帳號：', 'neverland-medusa' ); ?>
							<strong><?php echo esc_html( $payment_info['v_account'] ?? '-' ); ?></strong>
						</p>
					<?php elseif ( 'CVS' === $method ) : ?>
						<p>
							<?php esc_html_e( '繳費代碼：', 'neverland-medusa' ); ?>
							<strong><?php echo esc_html( $payment_info['payment_no'] ?? '-' ); ?></strong>
						</p>
					<?php elseif ( 'BARCODE' === $method ) : ?>
						<p>
							<?php esc_html_e( '條碼一：', 'neverland-medusa' ); ?>
							<strong><?php echo esc_html( $payment_info['barcode_1'] ?? '-' ); ?></strong>
						</p>
						<p>
							<?php esc_html_e( '條碼二：', 'neverland-medusa' ); ?>
							<strong><?php echo esc_html( $payment_info['barcode_2'] ?? '-' ); ?></strong>
						</p>
						<p>
							<?php esc_html_e( '條碼三：', 'neverland-medusa' ); ?>
							<strong><?php echo esc_html( $payment_info['barcode_3'] ?? '-' ); ?></strong>
						</p>
					<?php endif; ?>
					<?php if ( $expire_date ) : ?>
						<p>
							<?php esc_html_e( '繳費期限：', 'neverland-medusa' ); ?>
							<strong><?php echo esc_html( $expire_date ); ?></strong>
						</p>
					<?php endif; ?>
					<p class="neverland-medusa-order-confirmation__payment-info-note">
						<?php esc_html_e( '這份繳費資訊也已寄到您的信箱，逾期未繳費訂單將自動取消。', 'neverland-medusa' ); ?>
					</p>
				</div>
			<?php else : ?>
				<p class="woocommerce-info" role="status">
					<?php esc_html_e( '繳費資訊產生中，請稍候重新整理此頁面，或至您的信箱查收。', 'neverland-medusa' ); ?>
				</p>
			<?php endif; ?>

		<?php else : ?>

			<p class="woocommerce-notice woocommerce-notice--success woocommerce-thankyou-order-received-text">
				<?php esc_html_e( '感謝您，訂單已成立。', 'neverland-medusa' ); ?>
			</p>

			<p class="neverland-medusa-order-confirmation__test-note">
				<?php esc_html_e( '這是使用綠界（ECPay）測試環境完成的訂單，不會實際扣款。', 'neverland-medusa' ); ?>
			</p>

		<?php endif; ?>

		<ul class="woocommerce-order-overview woocommerce-thankyou-order-details order_details">
			<li class="woocommerce-order-overview__order order">
				<?php esc_html_e( '訂單編號：', 'neverland-medusa' ); ?>
				<?php
				// 對外顯示一律優先用 order_code（「日期 + 隨機碼」，不依序、
				// 猜不到規律)——不能直接顯示 display_id,那是資料庫自增序列。
				// 兩種來源的 $order 形狀都要接得到:直接查 /store/orders 拿到
				// 的是巢狀 metadata.order_code；綠界 OrderResultURL 反查拿到
				// 的 EcpayOrderSummaryView 是攤平的 order_code。display_id 只
				// 當最後 fallback(理論上不會缺,只是保底)。
				$display_order_code = $order['order_code']
					?? ( $order['metadata']['order_code'] ?? null )
					?? $order['display_id']
					?? $order['order_id']
					?? '';
				?>
				<strong><?php echo esc_html( (string) $display_order_code ); ?></strong>
			</li>

			<?php if ( ! empty( $order['created_at'] ) ) : ?>
				<li class="woocommerce-order-overview__date date">
					<?php esc_html_e( '日期：', 'neverland-medusa' ); ?>
					<strong><?php echo esc_html( date_i18n( get_option( 'date_format' ), strtotime( $order['created_at'] ) ) ); ?></strong>
				</li>
			<?php endif; ?>

			<?php if ( ! empty( $order['email'] ) ) : ?>
				<li class="woocommerce-order-overview__email email">
					<?php esc_html_e( 'Email：', 'neverland-medusa' ); ?>
					<strong><?php echo esc_html( $order['email'] ); ?></strong>
				</li>
			<?php endif; ?>

			<li class="woocommerce-order-overview__total total">
				<?php esc_html_e( '總計：', 'neverland-medusa' ); ?>
				<strong>
					<?php
					// subtotal 不是 total——見 class-medusa-client.php
					// get_order() 的說明，Medusa 的 order.total 在對應
					// payment_collection 被取消時會變成 0。
					$formatted_total = neverland_medusa_format_amount( $order['subtotal'] ?? $order['total'] ?? null, $order['currency_code'] ?? null );
					echo esc_html( $formatted_total ? $formatted_total : __( 'N/A', 'neverland-medusa' ) );
					?>
				</strong>
			</li>
		</ul>

		<?php if ( ! empty( $order['items'] ) && is_array( $order['items'] ) ) : ?>
			<section class="woocommerce-order-details">
				<h2 class="woocommerce-order-details__title"><?php esc_html_e( '訂單明細', 'neverland-medusa' ); ?></h2>

				<table class="woocommerce-table woocommerce-table--order-details shop_table order_details">
					<thead>
						<tr>
							<th class="woocommerce-table__product-name product-name"><?php esc_html_e( '商品', 'neverland-medusa' ); ?></th>
							<th class="woocommerce-table__product-table product-total"><?php esc_html_e( '單價', 'neverland-medusa' ); ?></th>
						</tr>
					</thead>
					<tbody>
						<?php foreach ( $order['items'] as $item ) : ?>
							<?php
							$title         = $item['product_title'] ?? __( 'Untitled product', 'neverland-medusa' );
							$variant_title = $item['variant_title'] ?? '';
							$quantity      = isset( $item['quantity'] ) ? (int) $item['quantity'] : 0;
							$unit_price    = $item['unit_price'] ?? null;
							$currency_code = $order['currency_code'] ?? null;
							?>
							<tr class="woocommerce-table__line-item order_item">
								<td class="woocommerce-table__product-name product-name">
									<?php echo esc_html( $title ); ?>
									<strong class="product-quantity">&times;&nbsp;<?php echo esc_html( (string) $quantity ); ?></strong>
									<?php if ( $variant_title ) : ?>
										<dl class="variation">
											<dd><?php echo esc_html( $variant_title ); ?></dd>
										</dl>
									<?php endif; ?>
								</td>
								<td class="woocommerce-table__product-total product-total">
									<span class="woocommerce-Price-amount amount">
										<?php
										$formatted_unit_price = neverland_medusa_format_amount( $unit_price, $currency_code );
										echo esc_html( $formatted_unit_price ? $formatted_unit_price : __( 'N/A', 'neverland-medusa' ) );
										?>
									</span>
								</td>
							</tr>
						<?php endforeach; ?>
					</tbody>
					<tfoot>
						<tr>
							<th scope="row"><?php esc_html_e( '總計：', 'neverland-medusa' ); ?></th>
							<td>
								<span class="woocommerce-Price-amount amount">
									<?php echo esc_html( $formatted_total ? $formatted_total : __( 'N/A', 'neverland-medusa' ) ); ?>
								</span>
							</td>
						</tr>
					</tfoot>
				</table>
			</section>
		<?php endif; ?>

	<?php else : ?>

		<p class="woocommerce-info" role="status">
			<?php esc_html_e( '找不到這筆訂單。', 'neverland-medusa' ); ?>
		</p>

	<?php endif; ?>
</div>
