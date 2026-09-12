<?php
/**
 * Login/register forms for the member popup panel
 * (Neverland_Member_Popup_Widget). Only shown to logged-out visitors —
 * order history / address management stay on the full /my-account/ page,
 * see templates/member-account.php.
 *
 * Posts to the same Neverland_Medusa_Member_Controller::LOGIN_ACTION /
 * REGISTER_ACTION admin-post.php actions as the full account page, with
 * `$redirect_to` set to the *current* page (not /my-account/) so a
 * successful login closes the popup and leaves the visitor where they were
 * instead of forcing a jump to the account page.
 *
 * Field ids are prefixed `nvmd-popup-` (distinct from member-account.php's
 * `login-email`/`register-email` etc.) because this popup is rendered
 * site-wide, including on the /my-account/ page itself while logged out —
 * without the prefix the two forms' ids would collide on that page.
 *
 * Expects in scope: `$redirect_to`, `$notice`, `$notice_msg`.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<div class="woocommerce nvmd-member-popup__forms">
	<?php if ( 'error' === $notice && $notice_msg ) : ?>
		<div class="woocommerce-error" role="alert"><?php echo esc_html( neverland_medusa_member_notice_message( $notice_msg ) ); ?></div>
	<?php endif; ?>

	<div class="nvmd-panel__tabs">
		<button type="button" class="nvmd-panel__tab is-active" data-nvmd-tab="login"><?php esc_html_e( '登入', 'neverland-medusa' ); ?></button>
		<button type="button" class="nvmd-panel__tab" data-nvmd-tab="register"><?php esc_html_e( '註冊', 'neverland-medusa' ); ?></button>
	</div>

	<div data-nvmd-tab-panel="login">
		<form class="woocommerce-form woocommerce-form-login login" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::LOGIN_ACTION ); ?>" />
			<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
			<?php wp_nonce_field( Neverland_Medusa_Member_Controller::LOGIN_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
			<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
				<label for="nvmd-popup-login-email" class="woocommerce-form__label"><?php esc_html_e( 'Email', 'neverland-medusa' ); ?></label>
				<input type="email" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="nvmd-popup-login-email" name="email" autocomplete="email" required />
			</p>
			<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
				<label for="nvmd-popup-login-password" class="woocommerce-form__label"><?php esc_html_e( '密碼', 'neverland-medusa' ); ?></label>
				<input type="password" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="nvmd-popup-login-password" name="password" autocomplete="current-password" required />
			</p>
			<p class="woocommerce-form-row form-row">
				<button type="submit" class="woocommerce-button button woocommerce-form-login__submit"><?php esc_html_e( '登入', 'neverland-medusa' ); ?></button>
			</p>
			<p class="lost_password">
				<a href="<?php echo esc_url( home_url( '/forgot-password/' ) ); ?>"><?php esc_html_e( '忘記密碼？', 'neverland-medusa' ); ?></a>
			</p>
		</form>
	</div>

	<div data-nvmd-tab-panel="register" hidden>
		<form class="woocommerce-form woocommerce-form-register register" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::REGISTER_ACTION ); ?>" />
			<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
			<?php wp_nonce_field( Neverland_Medusa_Member_Controller::REGISTER_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
			<p><?php esc_html_e( '在這裡註冊後會直接建立 Neverland 會員，仍可使用訪客結帳。', 'neverland-medusa' ); ?></p>
			<p class="woocommerce-form-row woocommerce-form-row--first form-row form-row-first">
				<label for="nvmd-popup-register-first-name" class="woocommerce-form__label"><?php esc_html_e( '名字', 'neverland-medusa' ); ?></label>
				<input type="text" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="nvmd-popup-register-first-name" name="first_name" autocomplete="given-name" required />
			</p>
			<p class="woocommerce-form-row woocommerce-form-row--last form-row form-row-last">
				<label for="nvmd-popup-register-last-name" class="woocommerce-form__label"><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?></label>
				<input type="text" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="nvmd-popup-register-last-name" name="last_name" autocomplete="family-name" />
			</p>
			<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
				<label for="nvmd-popup-register-email" class="woocommerce-form__label"><?php esc_html_e( 'Email', 'neverland-medusa' ); ?></label>
				<input type="email" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="nvmd-popup-register-email" name="email" autocomplete="email" required />
			</p>
			<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
				<label for="nvmd-popup-register-password" class="woocommerce-form__label"><?php esc_html_e( '密碼（至少 8 個字元）', 'neverland-medusa' ); ?></label>
				<input type="password" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="nvmd-popup-register-password" name="password" autocomplete="new-password" minlength="8" required />
			</p>
			<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
				<label for="nvmd-popup-register-password-confirm" class="woocommerce-form__label"><?php esc_html_e( '再次輸入密碼', 'neverland-medusa' ); ?></label>
				<input type="password" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="nvmd-popup-register-password-confirm" name="password_confirm" autocomplete="new-password" minlength="8" required />
			</p>
			<p class="woocommerce-form-row form-row">
				<button type="submit" class="woocommerce-Button woocommerce-button button woocommerce-form-register__submit"><?php esc_html_e( '建立會員', 'neverland-medusa' ); ?></button>
			</p>
		</form>
	</div>
</div>
