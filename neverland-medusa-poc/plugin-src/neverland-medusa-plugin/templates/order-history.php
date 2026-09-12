<?php
/**
 * Order history template for [medusa_order_history].
 *
 * Expects `$result` in scope: ['orders' => [...]] or an error shape.
 * Also expects `$redirect_to`, `$notice`, `$notice_msg` (see
 * class-order-history-shortcode.php::render()) — same
 * `nvmd_member_notice`/`nvmd_member_msg` query-arg convention
 * templates/member-account.php uses, needed here because both the
 * claim-order and request-cancellation forms below redirect back to this
 * same page.
 *
 * Table reuses WooCommerce core's real order-history classes verbatim
 * (`templates/myaccount/orders.php`: `woocommerce-orders-table
 * woocommerce-MyAccount-orders shop_table shop_table_responsive
 * my_account_orders account-orders-table`) — confirmed against
 * `themes/oceanwp/assets/css/woo/woocommerce.css`, which styles
 * `.my_account_orders .button` specifically (padding + a `:after` icon on
 * `.button.view`). Same trick class-checkout-assets.php already uses for
 * the cart page: borrow the real class names so the theme's existing CSS
 * (loaded via `maybe_enqueue_theme_woo_styles()` once the account page is
 * recognised as a Medusa commerce page) styles this for free instead of
 * rendering as an unstyled table.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$messages = array(
	'order_claim_submitted'  => __( '若該訂單與 Email 相符，認領連結已寄至該筆訂單的原始信箱。', 'neverland-medusa' ),
	'cancellation_requested' => __( '取消訂單的請求已送出，我們會盡快為您處理。', 'neverland-medusa' ),
);
?>
<div class="neverland-medusa-order-history">
	<h2><?php esc_html_e( '訂單記錄', 'neverland-medusa' ); ?></h2>

	<?php if ( 'error' === $notice && $notice_msg ) : ?>
		<div class="woocommerce-error" role="alert"><?php echo esc_html( $notice_msg ); ?></div>
	<?php elseif ( isset( $messages[ $notice ] ) ) : ?>
		<div class="woocommerce-message" role="alert"><?php echo esc_html( $messages[ $notice ] ); ?></div>
	<?php endif; ?>

	<?php if ( ! empty( $result['error'] ) ) : ?>

		<div class="woocommerce-error" role="alert">
			<?php
			echo esc_html(
				sprintf(
					/* translators: %s: error message from the Medusa API client */
					__( '無法載入訂單記錄：%s', 'neverland-medusa' ),
					$result['message'] ?? __( 'unknown error', 'neverland-medusa' )
				)
			);
			?>
		</div>

	<?php elseif ( empty( $result['orders'] ) ) : ?>

		<div class="woocommerce-info" role="alert">
			<?php esc_html_e( '目前沒有任何訂單記錄。', 'neverland-medusa' ); ?>
		</div>

	<?php else : ?>

		<table class="woocommerce-orders-table woocommerce-MyAccount-orders shop_table shop_table_responsive my_account_orders account-orders-table">
			<thead>
				<tr>
					<th class="woocommerce-orders-table__header"><?php esc_html_e( '訂單編號', 'neverland-medusa' ); ?></th>
					<th class="woocommerce-orders-table__header"><?php esc_html_e( '日期', 'neverland-medusa' ); ?></th>
					<th class="woocommerce-orders-table__header"><?php esc_html_e( '商品', 'neverland-medusa' ); ?></th>
					<th class="woocommerce-orders-table__header"><?php esc_html_e( '總計', 'neverland-medusa' ); ?></th>
					<th class="woocommerce-orders-table__header"><?php esc_html_e( '動作', 'neverland-medusa' ); ?></th>
				</tr>
			</thead>
			<tbody>
				<?php foreach ( $result['orders'] as $order ) : ?>
					<?php
					$items       = is_array( $order['items'] ?? null ) ? $order['items'] : array();
					$item_count  = count( $items );
					$first_title = $items[0]['product_title'] ?? $items[0]['title'] ?? '';

					if ( $item_count > 1 ) {
						/* translators: 1: first item's product title, 2: number of additional items */
						$items_summary = sprintf(
							__( '%1$s 等 %2$d 件', 'neverland-medusa' ),
							$first_title,
							$item_count
						);
					} else {
						$items_summary = $first_title;
					}

					$formatted_date  = ! empty( $order['created_at'] )
						? date_i18n( get_option( 'date_format' ), strtotime( $order['created_at'] ) )
						: '';
					// 用 subtotal 不是 total——2026-09-11 查證過（真實訂單
					// 資料）：Medusa 的 order.total 在對應
					// payment_collection 狀態是 "canceled" 時會變成 0，
					// 即使商品/運費明細都還在，導致已取消訂單的「總計」
					// 顯示成 NT$0（使用者原話：「訂單總計的金額為什麼
					// 怪怪的」）。subtotal 不受這個影響，一直是訂單原本
					// 的金額，才是「這筆訂單本來多少錢」該顯示的數字。
					// `?? $order['total']` 是防禦性 fallback，以防
					// Store API 這個 list 端點哪天不回傳 subtotal 欄位。
					$formatted_total = neverland_medusa_format_amount( $order['subtotal'] ?? $order['total'] ?? null, $order['currency_code'] ?? null );

					// 對外顯示一律優先用 order_code，不顯示依序遞增的
					// display_id（見 order-confirmation.php 同樣的說明）。
					$order_code_for_display = $order['metadata']['order_code'] ?? null;
					$display_order_code     = $order_code_for_display ?? $order['display_id'] ?? $order['id'];

					// 只有真的有 order_code + email 才連得到查詢訂單狀態頁
					// （[medusa_order_status]，見 templates/order-status.php）
					// ——沒有這兩個欄位就退回純文字，不要生一個查不到東西的
					// 死連結。用「這筆訂單自己的」email，不是目前登入會員的
					// email：兩者理論上該一樣，但認領過的舊訪客訂單原始
					// email 才是查詢頁實際比對的欄位（見
					// workflows/steps/lookup-order-status.ts），用訂單自己
					// 的欄位比較保險。
					$track_order_url = ( $order_code_for_display && ! empty( $order['email'] ) )
						? add_query_arg(
							array(
								'nvmd_order_code'  => rawurlencode( $order_code_for_display ),
								'nvmd_order_email' => rawurlencode( $order['email'] ),
							),
							home_url( '/track-order/' )
						)
						: '';
					?>
					<tr class="woocommerce-orders-table__row order">
						<td class="woocommerce-orders-table__cell woocommerce-orders-table__cell-order-number" data-title="<?php esc_attr_e( '訂單編號', 'neverland-medusa' ); ?>">
							<?php
							$order_number_label = sprintf(
								/* translators: %s: order code */
								__( '#%s', 'neverland-medusa' ),
								$display_order_code
							);
							?>
							<?php if ( $track_order_url ) : ?>
								<a href="<?php echo esc_url( $track_order_url ); ?>"><?php echo esc_html( $order_number_label ); ?></a>
							<?php else : ?>
								<?php echo esc_html( $order_number_label ); ?>
							<?php endif; ?>
						</td>
						<td class="woocommerce-orders-table__cell woocommerce-orders-table__cell-order-date" data-title="<?php esc_attr_e( '日期', 'neverland-medusa' ); ?>"><?php echo esc_html( $formatted_date ); ?></td>
						<td class="woocommerce-orders-table__cell woocommerce-orders-table__cell-order-items" data-title="<?php esc_attr_e( '商品', 'neverland-medusa' ); ?>"><?php echo esc_html( $items_summary ); ?></td>
						<td class="woocommerce-orders-table__cell woocommerce-orders-table__cell-order-total" data-title="<?php esc_attr_e( '總計', 'neverland-medusa' ); ?>"><?php echo $formatted_total ? esc_html( $formatted_total ) : esc_html__( 'N/A', 'neverland-medusa' ); ?></td>
						<td class="woocommerce-orders-table__cell woocommerce-orders-table__cell-order-actions" data-title="<?php esc_attr_e( '動作', 'neverland-medusa' ); ?>">
							<?php
							$already_canceled     = 'canceled' === ( $order['status'] ?? '' );
							$cancellation_requested_at = $order['metadata']['cancellation_requested_at'] ?? '';
							?>
							<?php if ( $already_canceled ) : ?>
								<?php esc_html_e( '已取消', 'neverland-medusa' ); ?>
							<?php elseif ( $cancellation_requested_at ) : ?>
								<?php esc_html_e( '已送出取消請求', 'neverland-medusa' ); ?>
							<?php else : ?>
								<details class="neverland-medusa-request-cancellation">
									<summary class="woocommerce-Button button"><?php esc_html_e( '要求取消訂單', 'neverland-medusa' ); ?></summary>
									<form class="woocommerce-form" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
										<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::REQUEST_CANCELLATION_ACTION ); ?>" />
										<input type="hidden" name="order_id" value="<?php echo esc_attr( $order['id'] ); ?>" />
										<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
										<?php wp_nonce_field( Neverland_Medusa_Member_Controller::REQUEST_CANCELLATION_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
										<p class="woocommerce-form-row form-row">
											<label for="nvmd-cancellation-reason-<?php echo esc_attr( $order['id'] ); ?>"><?php esc_html_e( '取消原因（選填）', 'neverland-medusa' ); ?></label>
											<textarea class="woocommerce-Input woocommerce-Input--text input-text" id="nvmd-cancellation-reason-<?php echo esc_attr( $order['id'] ); ?>" name="reason" rows="2"></textarea>
										</p>
										<p>
											<button type="submit" class="woocommerce-button button"><?php esc_html_e( '送出取消請求', 'neverland-medusa' ); ?></button>
										</p>
									</form>
								</details>
							<?php endif; ?>
						</td>
					</tr>
				<?php endforeach; ?>
			</tbody>
		</table>

	<?php endif; ?>

	<details class="neverland-medusa-claim-order">
		<summary class="woocommerce-Button button"><?php esc_html_e( '找不到某筆訂單？', 'neverland-medusa' ); ?></summary>
		<p><?php esc_html_e( '如果您先前是以訪客身分結帳，可以在這裡把那筆訂單認領到目前的會員帳號。', 'neverland-medusa' ); ?></p>
		<form class="woocommerce-form" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::CLAIM_ORDER_ACTION ); ?>" />
			<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
			<?php wp_nonce_field( Neverland_Medusa_Member_Controller::CLAIM_ORDER_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
			<p class="woocommerce-form-row form-row form-row-first">
				<label for="nvmd-claim-order-code"><?php esc_html_e( '訂單編號', 'neverland-medusa' ); ?></label>
				<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" id="nvmd-claim-order-code" name="order_code" placeholder="NL20260815-X7K2P9" required />
			</p>
			<p class="woocommerce-form-row form-row form-row-last">
				<label for="nvmd-claim-order-email"><?php esc_html_e( '當初結帳使用的 Email', 'neverland-medusa' ); ?></label>
				<input type="email" class="woocommerce-Input woocommerce-Input--text input-text" id="nvmd-claim-order-email" name="order_email" required />
			</p>
			<p>
				<button type="submit" class="woocommerce-button button"><?php esc_html_e( '認領這筆訂單', 'neverland-medusa' ); ?></button>
			</p>
		</form>
	</details>
</div>
