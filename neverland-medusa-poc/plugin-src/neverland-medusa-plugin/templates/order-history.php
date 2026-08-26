<?php
/**
 * Order history template for [medusa_order_history].
 *
 * Expects `$result` in scope: ['orders' => [...]] or an error shape.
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

?>
<div class="neverland-medusa-order-history">
	<h2><?php esc_html_e( '訂單記錄', 'neverland-medusa' ); ?></h2>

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
					$formatted_total = neverland_medusa_format_amount( $order['total'] ?? null, $order['currency_code'] ?? null );

					// 對外顯示一律優先用 order_code，不顯示依序遞增的
					// display_id（見 order-confirmation.php 同樣的說明）。
					$display_order_code = ( $order['metadata']['order_code'] ?? null )
						?? $order['display_id']
						?? $order['id'];
					?>
					<tr class="woocommerce-orders-table__row order">
						<td class="woocommerce-orders-table__cell woocommerce-orders-table__cell-order-number" data-title="<?php esc_attr_e( '訂單編號', 'neverland-medusa' ); ?>">
							<?php
							echo esc_html(
								sprintf(
									/* translators: %s: order code */
									__( '#%s', 'neverland-medusa' ),
									$display_order_code
								)
							);
							?>
						</td>
						<td class="woocommerce-orders-table__cell woocommerce-orders-table__cell-order-date" data-title="<?php esc_attr_e( '日期', 'neverland-medusa' ); ?>"><?php echo esc_html( $formatted_date ); ?></td>
						<td class="woocommerce-orders-table__cell" data-title="<?php esc_attr_e( '商品', 'neverland-medusa' ); ?>"><?php echo esc_html( $items_summary ); ?></td>
						<td class="woocommerce-orders-table__cell woocommerce-orders-table__cell-order-total" data-title="<?php esc_attr_e( '總計', 'neverland-medusa' ); ?>"><?php echo $formatted_total ? esc_html( $formatted_total ) : esc_html__( 'N/A', 'neverland-medusa' ); ?></td>
					</tr>
				<?php endforeach; ?>
			</tbody>
		</table>

	<?php endif; ?>
</div>
