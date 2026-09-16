<?php
/**
 * Template for [medusa_coupon_wallet] — see class-coupon-wallet-shortcode.php.
 *
 * Expects in scope: `$result` (the decoded API response — `$result['wallet']`
 * has `available`/`used`/`expired` arrays, or `$result['error']`),
 * `$notice`/`$notice_msg` (post-claim feedback), `$redirect_to` (current
 * page URL, used as the claim form's redirect target).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$messages = array(
	'coupon_claimed' => __( '優惠券已加入您的錢包。', 'neverland-medusa' ),
);

$wallet = array(
	'available' => array(),
	'used'      => array(),
	'expired'   => array(),
);

if ( empty( $result['error'] ) && ! empty( $result['wallet'] ) && is_array( $result['wallet'] ) ) {
	$wallet = wp_parse_args( $result['wallet'], $wallet );
}

?>
<div class="neverland-medusa-coupon-wallet">
	<h2><?php esc_html_e( '優惠券', 'neverland-medusa' ); ?></h2>

	<?php if ( 'error' === $notice && $notice_msg ) : ?>
		<div class="woocommerce-error" role="alert"><?php echo esc_html( $notice_msg ); ?></div>
	<?php elseif ( isset( $messages[ $notice ] ) ) : ?>
		<div class="woocommerce-message" role="alert"><?php echo esc_html( $messages[ $notice ] ); ?></div>
	<?php endif; ?>

	<?php if ( ! empty( $result['error'] ) ) : ?>
		<div class="woocommerce-error" role="alert">
			<?php esc_html_e( '查詢優惠券時發生問題，請稍後再試一次。', 'neverland-medusa' ); ?>
		</div>
	<?php endif; ?>

	<div class="nvmd-account-section nvmd-coupon-wallet__claim">
		<h3><?php esc_html_e( '領取優惠券', 'neverland-medusa' ); ?></h3>
		<form class="woocommerce-form" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::CLAIM_COUPON_ACTION ); ?>" />
			<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
			<?php wp_nonce_field( Neverland_Medusa_Member_Controller::CLAIM_COUPON_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
			<p class="woocommerce-form-row form-row">
				<label for="nvmd-coupon-code"><?php esc_html_e( '請輸入優惠碼', 'neverland-medusa' ); ?></label>
			</p>
			<div class="nvmd-coupon-wallet__claim-row">
				<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" id="nvmd-coupon-code" name="coupon_code" required />
				<button type="submit" class="woocommerce-button button"><?php esc_html_e( '領取', 'neverland-medusa' ); ?></button>
			</div>
		</form>
	</div>

	<div class="nvmd-account-section nvmd-coupon-wallet__list" data-nvmd-tabs>
		<div class="nvmd-tabs">
			<button type="button" class="nvmd-tabs__tab is-active" data-nvmd-tab="available"><?php esc_html_e( '可使用', 'neverland-medusa' ); ?></button>
			<button type="button" class="nvmd-tabs__tab" data-nvmd-tab="used"><?php esc_html_e( '已使用', 'neverland-medusa' ); ?></button>
			<button type="button" class="nvmd-tabs__tab" data-nvmd-tab="expired"><?php esc_html_e( '已失效', 'neverland-medusa' ); ?></button>
		</div>

		<div data-nvmd-tab-panel="available">
			<?php if ( empty( $wallet['available'] ) ) : ?>
				<p><?php esc_html_e( '目前沒有可使用的優惠券。', 'neverland-medusa' ); ?></p>
			<?php else : ?>
				<ul class="nvmd-coupon-wallet__entries">
					<?php foreach ( $wallet['available'] as $entry ) : ?>
						<li>
							<strong><?php echo esc_html( $entry['code'] ?? '' ); ?></strong>
							<?php if ( ! empty( $entry['description'] ) ) : ?>
								<span class="nvmd-coupon-wallet__desc"><?php echo esc_html( $entry['description'] ); ?></span>
							<?php endif; ?>
							<span class="nvmd-coupon-wallet__date">
								<?php
								$claimed_at_ts = ! empty( $entry['claimed_at'] ) ? strtotime( $entry['claimed_at'] ) : false;
								echo esc_html(
									sprintf(
										/* translators: %s: date the coupon was claimed */
										__( '領取日期：%s', 'neverland-medusa' ),
										$claimed_at_ts ? date_i18n( get_option( 'date_format' ), $claimed_at_ts ) : ''
									)
								);
								?>
							</span>
						</li>
					<?php endforeach; ?>
				</ul>
			<?php endif; ?>
		</div>

		<div data-nvmd-tab-panel="used" hidden>
			<?php if ( empty( $wallet['used'] ) ) : ?>
				<p><?php esc_html_e( '目前沒有已使用的優惠券。', 'neverland-medusa' ); ?></p>
			<?php else : ?>
				<ul class="nvmd-coupon-wallet__entries">
					<?php foreach ( $wallet['used'] as $entry ) : ?>
						<li>
							<strong><?php echo esc_html( $entry['code'] ?? '' ); ?></strong>
							<?php if ( ! empty( $entry['description'] ) ) : ?>
								<span class="nvmd-coupon-wallet__desc"><?php echo esc_html( $entry['description'] ); ?></span>
							<?php endif; ?>
							<span class="nvmd-coupon-wallet__date">
								<?php
								$used_at_ts = ! empty( $entry['used_at'] ) ? strtotime( $entry['used_at'] ) : false;
								echo esc_html(
									sprintf(
										/* translators: %s: date the coupon was used */
										__( '使用日期：%s', 'neverland-medusa' ),
										$used_at_ts ? date_i18n( get_option( 'date_format' ), $used_at_ts ) : ''
									)
								);
								?>
							</span>
						</li>
					<?php endforeach; ?>
				</ul>
			<?php endif; ?>
		</div>

		<div data-nvmd-tab-panel="expired" hidden>
			<?php if ( empty( $wallet['expired'] ) ) : ?>
				<p><?php esc_html_e( '目前沒有已失效的優惠券。', 'neverland-medusa' ); ?></p>
			<?php else : ?>
				<ul class="nvmd-coupon-wallet__entries">
					<?php foreach ( $wallet['expired'] as $entry ) : ?>
						<li>
							<strong><?php echo esc_html( $entry['code'] ?? '' ); ?></strong>
							<?php if ( ! empty( $entry['description'] ) ) : ?>
								<span class="nvmd-coupon-wallet__desc"><?php echo esc_html( $entry['description'] ); ?></span>
							<?php endif; ?>
						</li>
					<?php endforeach; ?>
				</ul>
			<?php endif; ?>
		</div>
	</div>
</div>
