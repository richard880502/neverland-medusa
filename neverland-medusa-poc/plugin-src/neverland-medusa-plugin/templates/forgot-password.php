<?php
/**
 * "Forgot password" email-entry form. See
 * Neverland_Medusa_Member_Controller::render_forgot_password()/
 * handle_forgot_password().
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$messages = array(
	'password_reset_sent' => __( '若該 Email 已註冊，重設密碼信將寄出，請至信箱查收。', 'neverland-medusa' ),
);
?>
<div class="neverland-medusa-member">
	<?php if ( 'error' === $notice && $notice_msg ) : ?>
		<p class="neverland-medusa-error"><?php echo esc_html( $notice_msg ); ?></p>
	<?php elseif ( isset( $messages[ $notice ] ) ) : ?>
		<p class="neverland-medusa-notice"><?php echo esc_html( $messages[ $notice ] ); ?></p>
	<?php endif; ?>

	<section class="neverland-medusa-member__forgot-password">
		<h3><?php esc_html_e( '忘記密碼', 'neverland-medusa' ); ?></h3>
		<p><?php esc_html_e( '請輸入註冊時使用的 Email，我們會寄送重設密碼連結給您。', 'neverland-medusa' ); ?></p>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::FORGOT_PASSWORD_ACTION ); ?>" />
			<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
			<?php wp_nonce_field( Neverland_Medusa_Member_Controller::FORGOT_PASSWORD_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
			<p><label><?php esc_html_e( 'Email', 'neverland-medusa' ); ?><br /><input type="email" name="email" autocomplete="email" required /></label></p>
			<button type="submit" class="neverland-medusa-button"><?php esc_html_e( '寄送重設密碼信', 'neverland-medusa' ); ?></button>
		</form>
	</section>
</div>
