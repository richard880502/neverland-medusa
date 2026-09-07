<?php
/**
 * Result page for [medusa_accept_order_transfer]. No form — this is a
 * "click a link, see a result" page, same idea as order-confirmation.php's
 * pending/failed branches.
 *
 * Expects `$success` (bool) and `$error_message` (string) in scope.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

?>
<div class="neverland-medusa-order-transfer">
	<?php if ( $success ) : ?>
		<div class="woocommerce-message" role="alert">
			<?php esc_html_e( '訂單已經成功移轉到您的會員帳號，登入後即可在「訂單記錄」看到這筆訂單。', 'neverland-medusa' ); ?>
		</div>
	<?php else : ?>
		<div class="woocommerce-error" role="alert">
			<?php echo esc_html( $error_message ); ?>
		</div>
	<?php endif; ?>
</div>
