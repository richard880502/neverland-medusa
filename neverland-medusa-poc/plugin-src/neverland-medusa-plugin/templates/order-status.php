<?php
/**
 * Template for [medusa_order_status] — see class-order-status-shortcode.php.
 *
 * Expects in scope: `$submitted` (bool), `$order` (array|null, the decoded
 * `order` key from lookup_order_status()), `$error` (string), `$order_code`
 * and `$email` (the submitted values, re-shown in the form so a mistyped
 * value isn't silently cleared), and `$is_logged_in` (bool — hides the
 * guest lookup form and shows a "back to order history" link instead when
 * a member is viewing this page, see class-order-status-shortcode.php's
 * 2026-09-11 docblock entry for why).
 *
 * 2026-09-11：訂單編號＋訂購日期改放到標題右側的小字區塊
 * （`.nvmd-order-status__meta`），標題本身改成通用的「訂單詳細資訊」不
 * 重複帶編號——直接照使用者透過 Claude in Chrome 連上他自己 Apple 帳號、
 * 給我看的真實 Apple 訂單詳細頁排版（訂單編號/下達日期放右上角小字，
 * 大標題是通用文案，不是訂單編號本身）。原本彙總表格裡的「訂購日期」列
 * 移除，避免跟這個新的區塊重複顯示同一個資訊兩次。
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Medusa 訂單/付款狀態的中文對照。刻意就地寫在這個模板裡，不是共用到
 * functions.php——目前只有這個頁面需要把狀態顯示給訪客看（訂單記錄頁只
 * 顯示商品跟金額，見 templates/order-history.php），沒有第二個使用者要
 * 重複這份對照表。
 *
 * 2026-09-11：出貨狀態改用下面的進度條（$order['progress']，見後端
 * lookup-order-status.ts 的 deriveProgress()）取代原本這裡的
 * 'fulfillment' 對照表，所以只剩 payment／order 兩組。
 */
$nvmd_status_labels = array(
	// 對照 Medusa payment_collection 實際的狀態值（不是猜的，見後端
	// workflows/steps/lookup-order-status.ts 的 derivePaymentStatus()
	// 說明——這幾個值直接讀 staging 真實訂單的 payment_collections.status
	// 核對過）。
	'payment'     => array(
		'not_paid'              => __( '尚未付款', 'neverland-medusa' ),
		'awaiting'              => __( '付款處理中', 'neverland-medusa' ),
		'authorized'            => __( '已授權，等待請款', 'neverland-medusa' ),
		'partially_authorized'  => __( '部分授權', 'neverland-medusa' ),
		'captured'              => __( '已付款', 'neverland-medusa' ),
		'completed'             => __( '已付款', 'neverland-medusa' ),
		'partially_captured'    => __( '部分付款', 'neverland-medusa' ),
		'failed'                => __( '付款失敗', 'neverland-medusa' ),
		'refunded'              => __( '已退款', 'neverland-medusa' ),
		'partially_refunded'    => __( '部分退款', 'neverland-medusa' ),
		'canceled'              => __( '付款已取消', 'neverland-medusa' ),
		'requires_action'       => __( '付款需要進一步驗證', 'neverland-medusa' ),
	),
	'order'       => array(
		'pending'         => __( '處理中', 'neverland-medusa' ),
		'completed'       => __( '已完成', 'neverland-medusa' ),
		'archived'        => __( '已封存', 'neverland-medusa' ),
		'canceled'        => __( '已取消', 'neverland-medusa' ),
		'requires_action' => __( '需要進一步處理', 'neverland-medusa' ),
	),
);

/**
 * @param string $group payment|order
 * @param string $value 後端回傳的原始狀態值
 */
function neverland_medusa_order_status_label( $group, $value ) {
	global $nvmd_status_labels;
	return $nvmd_status_labels[ $group ][ $value ] ?? $value;
}
?>
<div class="neverland-medusa-order-status">
	<?php if ( $is_logged_in ) : ?>
		<p class="nvmd-order-status__back">
			<a href="<?php echo esc_url( home_url( '/my-account/?nvmd_tab=orders' ) ); ?>">&lsaquo; <?php esc_html_e( '返回訂單記錄', 'neverland-medusa' ); ?></a>
		</p>
	<?php else : ?>
		<h2><?php esc_html_e( '查詢訂單狀態', 'neverland-medusa' ); ?></h2>
		<p class="nvmd-order-status__intro">
			<?php esc_html_e( '輸入訂單確認信裡的訂單編號，以及當初結帳使用的 Email，即可查詢訂單目前狀態。', 'neverland-medusa' ); ?>
		</p>

		<form class="woocommerce-form nvmd-order-status__form" method="get">
			<p class="woocommerce-form-row form-row form-row-first">
				<label for="nvmd-order-status-code"><?php esc_html_e( '訂單編號', 'neverland-medusa' ); ?></label>
				<input
					type="text"
					class="woocommerce-Input woocommerce-Input--text input-text"
					id="nvmd-order-status-code"
					name="nvmd_order_code"
					placeholder="NL20260815-X7K2P9"
					value="<?php echo esc_attr( $order_code ); ?>"
					required
				/>
			</p>
			<p class="woocommerce-form-row form-row form-row-last">
				<label for="nvmd-order-status-email"><?php esc_html_e( '當初結帳使用的 Email', 'neverland-medusa' ); ?></label>
				<input
					type="email"
					class="woocommerce-Input woocommerce-Input--text input-text"
					id="nvmd-order-status-email"
					name="nvmd_order_email"
					value="<?php echo esc_attr( $email ); ?>"
					required
				/>
			</p>
			<p>
				<button type="submit" class="woocommerce-button button"><?php esc_html_e( '查詢', 'neverland-medusa' ); ?></button>
			</p>
		</form>
	<?php endif; ?>

	<?php if ( ! $submitted && $is_logged_in ) : ?>
		<div class="woocommerce-info" role="alert">
			<?php esc_html_e( '請至訂單記錄選擇要查看的訂單。', 'neverland-medusa' ); ?>
		</div>
	<?php elseif ( $submitted ) : ?>
		<?php if ( $error ) : ?>
			<div class="woocommerce-error" role="alert"><?php echo esc_html( $error ); ?></div>
		<?php elseif ( ! $order ) : ?>
			<div class="woocommerce-info" role="alert">
				<?php esc_html_e( '查無符合的訂單，請確認訂單編號與 Email 是否正確。', 'neverland-medusa' ); ?>
			</div>
		<?php else : ?>
			<?php
			$order_created_at_formatted = ! empty( $order['created_at'] )
				? date_i18n( get_option( 'date_format' ), strtotime( $order['created_at'] ) )
				: '';
			?>
			<div class="nvmd-order-status__result">
				<div class="nvmd-order-status__header">
					<h3><?php esc_html_e( '訂單詳細資訊', 'neverland-medusa' ); ?></h3>
					<div class="nvmd-order-status__meta">
						<p>
							<?php
							echo esc_html(
								sprintf(
									/* translators: %s: order code */
									__( '訂單編號：%s', 'neverland-medusa' ),
									$order['order_code'] ?? ''
								)
							);
							?>
						</p>
						<?php if ( $order_created_at_formatted ) : ?>
							<p>
								<?php
								echo esc_html(
									sprintf(
										/* translators: %s: formatted order date */
										__( '訂購日期：%s', 'neverland-medusa' ),
										$order_created_at_formatted
									)
								);
								?>
							</p>
						<?php endif; ?>
					</div>
				</div>

				<?php
				/**
				 * 出貨進度條——參考 Apple 官網訂單查詢頁的四階段設計
				 * （2026-09-11 使用者指定的參考樣式）：大標題顯示目前階段
				 * +日期、一條填色進度線、下面四個階段名稱。階段名稱依訂單
				 * 是超商取貨還是宅配動態決定（見後端 lookup-order-status.ts
				 * 的 deriveProgress()，前端不用自己判斷）。
				 *
				 * 訂單取消／超商逾期退回這種不落在線性進度上的情況
				 * （`is_failed`），不畫進度條，改顯示跟其他訊息一致的
				 * `.woocommerce-error` 提示。
				 */
				$progress = $order['progress'] ?? null;
				if ( $progress ) :
					if ( ! empty( $progress['is_failed'] ) ) :
						?>
						<div class="woocommerce-error" role="alert"><?php echo esc_html( $progress['failed_label'] ?? '' ); ?></div>
						<?php
					else :
						$active_index  = (int) ( $progress['active_index'] ?? 0 );
						$stage_labels  = is_array( $progress['stage_labels'] ?? null ) ? $progress['stage_labels'] : array();
						$stage_count   = count( $stage_labels );
						$fill_percent  = $stage_count > 1 ? max( 0, min( 100, ( $active_index / ( $stage_count - 1 ) ) * 100 ) ) : 0;
						$current_label = $stage_labels[ $active_index ] ?? '';
						$updated_at_ts  = ! empty( $progress['updated_at'] ) ? strtotime( $progress['updated_at'] ) : false;
						?>
						<div class="nvmd-order-progress">
							<p class="nvmd-order-progress__headline">
								<?php
								echo esc_html( $current_label );
								if ( $updated_at_ts ) {
									echo ' ' . esc_html( date_i18n( get_option( 'date_format' ), $updated_at_ts ) );
								}
								?>
							</p>
							<div class="nvmd-order-progress__bar">
								<div class="nvmd-order-progress__fill" style="width: <?php echo esc_attr( $fill_percent ); ?>%;"></div>
							</div>
							<div class="nvmd-order-progress__labels">
								<?php foreach ( $stage_labels as $index => $label ) : ?>
									<span class="nvmd-order-progress__label<?php echo $index <= $active_index ? ' nvmd-order-progress__label--active' : ''; ?>">
										<?php echo esc_html( $label ); ?>
									</span>
								<?php endforeach; ?>
							</div>
						</div>
						<?php
					endif;
				endif;
				?>

				<table class="nvmd-order-status__summary">
					<tbody>
						<tr>
							<th><?php esc_html_e( '訂單狀態', 'neverland-medusa' ); ?></th>
							<td><?php echo esc_html( neverland_medusa_order_status_label( 'order', $order['status'] ?? '' ) ); ?></td>
						</tr>
						<tr>
							<th><?php esc_html_e( '付款狀態', 'neverland-medusa' ); ?></th>
							<td><?php echo esc_html( neverland_medusa_order_status_label( 'payment', $order['payment_status'] ?? '' ) ); ?></td>
						</tr>
						<?php if ( ! empty( $order['shipping_method'] ) ) : ?>
							<tr>
								<th><?php esc_html_e( '運送方式', 'neverland-medusa' ); ?></th>
								<td><?php echo esc_html( $order['shipping_method'] ); ?></td>
							</tr>
						<?php endif; ?>
						<?php if ( ! empty( $order['pickup_store_name'] ) ) : ?>
							<tr>
								<th><?php esc_html_e( '取貨門市', 'neverland-medusa' ); ?></th>
								<td><?php echo esc_html( $order['pickup_store_name'] ); ?></td>
							</tr>
						<?php endif; ?>
						<?php
						/**
						 * 2026-09-21：使用者反映「物流資訊其實也需要物流編號」——這裡的
						 * 「物流編號」指 `logistics_number`（綠界回應的
						 * `CVSPaymentNo`／寄貨編號),是客人在超商臨櫃能實際核對的
						 * 憑證號碼,跟上面 Apple 風格進度條顯示的語意化狀態
						 * （「已到店」等)是兩件事——進度條讓客人知道「大概到哪一步」,
						 * 這個號碼是「真的要去超商核對/查詢時用的憑證」。綠界建單
						 * 成功前這個欄位是 null,所以只在有值的時候才顯示這一列。
						 */
						if ( ! empty( $order['logistics_number'] ) ) :
							?>
							<tr>
								<th><?php esc_html_e( '物流編號', 'neverland-medusa' ); ?></th>
								<td><?php echo esc_html( $order['logistics_number'] ); ?></td>
							</tr>
						<?php endif; ?>
						<tr>
							<th><?php esc_html_e( '訂單總計', 'neverland-medusa' ); ?></th>
							<td><?php echo esc_html( neverland_medusa_format_amount( $order['total'] ?? null, $order['currency_code'] ?? null ) ?? '' ); ?></td>
						</tr>
					</tbody>
				</table>

				<?php if ( ! empty( $order['items'] ) && is_array( $order['items'] ) ) : ?>
					<ul class="nvmd-order-status__items">
						<?php foreach ( $order['items'] as $item ) : ?>
							<li class="nvmd-order-status__item">
								<?php if ( ! empty( $item['thumbnail'] ) ) : ?>
									<img src="<?php echo esc_url( $item['thumbnail'] ); ?>" alt="" loading="lazy" />
								<?php endif; ?>
								<span class="nvmd-order-status__item-title">
									<?php
									echo esc_html( $item['title'] ?? '' );
									if ( ! empty( $item['variant_title'] ) && 'Default variant' !== $item['variant_title'] ) {
										echo ' - ' . esc_html( $item['variant_title'] );
									}
									?>
								</span>
								<span class="nvmd-order-status__item-qty">
									<?php
									echo esc_html(
										sprintf(
											/* translators: %d: quantity */
											__( '× %d', 'neverland-medusa' ),
											(int) ( $item['quantity'] ?? 0 )
										)
									);
									?>
								</span>
							</li>
						<?php endforeach; ?>
					</ul>
				<?php endif; ?>
			</div>
		<?php endif; ?>
	<?php endif; ?>
</div>
