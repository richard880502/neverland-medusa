<?php
/**
 * Order history template for [medusa_order_history].
 *
 * Expects `$result` in scope: ['orders' => [...]] or an error shape.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

?>
<div class="neverland-medusa-order-history">
	<h3><?php esc_html_e( '訂單記錄', 'neverland-medusa' ); ?></h3>

	<?php if ( ! empty( $result['error'] ) ) : ?>

		<p class="neverland-medusa-error">
			<?php
			echo esc_html(
				sprintf(
					/* translators: %s: error message from the Medusa API client */
					__( '無法載入訂單記錄：%s', 'neverland-medusa' ),
					$result['message'] ?? __( 'unknown error', 'neverland-medusa' )
				)
			);
			?>
		</p>

	<?php elseif ( empty( $result['orders'] ) ) : ?>

		<p><?php esc_html_e( '目前沒有任何訂單記錄。', 'neverland-medusa' ); ?></p>

	<?php else : ?>

		<table class="neverland-medusa-cart__table neverland-medusa-order-history__table">
			<thead>
				<tr>
					<th><?php esc_html_e( '訂單編號', 'neverland-medusa' ); ?></th>
					<th><?php esc_html_e( '日期', 'neverland-medusa' ); ?></th>
					<th><?php esc_html_e( '商品', 'neverland-medusa' ); ?></th>
					<th><?php esc_html_e( '總計', 'neverland-medusa' ); ?></th>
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
					?>
					<tr>
						<td>
							<?php
							// 對外顯示一律優先用 order_code，不顯示依序遞增的
							// display_id（見 order-confirmation.php 同樣的說明）。
							$display_order_code = ( $order['metadata']['order_code'] ?? null )
								?? $order['display_id']
								?? $order['id'];
							echo esc_html(
								sprintf(
									/* translators: %s: order code */
									__( '#%s', 'neverland-medusa' ),
									$display_order_code
								)
							);
							?>
						</td>
						<td><?php echo esc_html( $formatted_date ); ?></td>
						<td><?php echo esc_html( $items_summary ); ?></td>
						<td><?php echo $formatted_total ? esc_html( $formatted_total ) : esc_html__( 'N/A', 'neverland-medusa' ); ?></td>
					</tr>
				<?php endforeach; ?>
			</tbody>
		</table>

	<?php endif; ?>
</div>
