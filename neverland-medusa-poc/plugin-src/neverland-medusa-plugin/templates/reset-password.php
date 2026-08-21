<?php
/**
 * "Set new password" form. Expects a `$token` variable in scope (the
 * 15-minute reset JWT read from `?token=` by
 * Neverland_Medusa_Member_Controller::render_reset_password()).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<div class="neverland-medusa-member">
	<?php if ( 'error' === $notice && $notice_msg ) : ?>
		<p class="neverland-medusa-error"><?php echo esc_html( $notice_msg ); ?></p>
	<?php endif; ?>

	<section class="neverland-medusa-member__reset-password">
		<h3><?php esc_html_e( '設定新密碼', 'neverland-medusa' ); ?></h3>

		<?php if ( '' === $token ) : ?>
			<p class="neverland-medusa-error"><?php esc_html_e( '重設密碼連結無效，請重新申請。', 'neverland-medusa' ); ?></p>
		<?php else : ?>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::RESET_PASSWORD_ACTION ); ?>" />
				<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
				<input type="hidden" name="token" value="<?php echo esc_attr( $token ); ?>" />
				<?php wp_nonce_field( Neverland_Medusa_Member_Controller::RESET_PASSWORD_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
				<p><label><?php esc_html_e( '新密碼（至少 8 個字元）', 'neverland-medusa' ); ?><br /><input type="password" name="password" autocomplete="new-password" minlength="8" required /></label></p>
				<p><label><?php esc_html_e( '再次輸入新密碼', 'neverland-medusa' ); ?><br /><input type="password" name="password_confirm" autocomplete="new-password" minlength="8" required /></label></p>
				<button type="submit" class="neverland-medusa-button"><?php esc_html_e( '更新密碼', 'neverland-medusa' ); ?></button>
			</form>
		<?php endif; ?>
	</section>
</div>
