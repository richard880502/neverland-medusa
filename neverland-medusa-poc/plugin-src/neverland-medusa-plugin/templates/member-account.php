<?php
/**
 * Medusa-backed member account and authentication forms.
 *
 * Expects `$addresses` (array of Medusa Store API address objects, fetched
 * by Neverland_Medusa_Member_Controller::render_account() alongside
 * `$customer`) in addition to the pre-existing `$customer`/`$token`/
 * `$notice`/`$notice_msg`/`$redirect_to` variables.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$messages = array(
	'logged_in'            => __( '登入成功。', 'neverland-medusa' ),
	'registered'           => __( '註冊完成，您已經成為 Neverland 會員。', 'neverland-medusa' ),
	'logged_out'           => __( '您已安全登出。', 'neverland-medusa' ),
	'password_reset_sent'  => __( '若該 Email 已註冊，重設密碼信將寄出，請至信箱查收。', 'neverland-medusa' ),
	'password_reset_done'  => __( '密碼已更新，請用新密碼登入。', 'neverland-medusa' ),
	'verification_sent'    => __( '驗證信已寄出，請至信箱查收。', 'neverland-medusa' ),
	'profile_updated'      => __( '會員資料已更新。', 'neverland-medusa' ),
	'address_saved'        => __( '地址已儲存。', 'neverland-medusa' ),
	'address_deleted'      => __( '地址已刪除。', 'neverland-medusa' ),
);
?>
<div class="neverland-medusa-member">
	<?php if ( 'error' === $notice && $notice_msg ) : ?>
		<p class="neverland-medusa-error"><?php echo esc_html( $notice_msg ); ?></p>
	<?php elseif ( isset( $messages[ $notice ] ) ) : ?>
		<p class="neverland-medusa-notice"><?php echo esc_html( $messages[ $notice ] ); ?></p>
	<?php endif; ?>

	<?php if ( $customer ) : ?>
		<section class="neverland-medusa-member__summary">
			<h3><?php esc_html_e( '會員中心', 'neverland-medusa' ); ?></h3>
			<p>
				<?php
				echo esc_html(
					sprintf(
						/* translators: %s customer display name */
						__( '%s，您好！', 'neverland-medusa' ),
						trim( ( $customer['first_name'] ?? '' ) . ' ' . ( $customer['last_name'] ?? '' ) ) ?: ( $customer['email'] ?? '' )
					)
				);
				?>
			</p>
			<p><?php echo esc_html( $customer['email'] ?? '' ); ?></p>

			<?php if ( empty( $customer['metadata']['email_verified_at'] ) ) : ?>
				<p class="neverland-medusa-notice">
					<?php esc_html_e( '您的 Email 尚未驗證。', 'neverland-medusa' ); ?>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline;">
						<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::RESEND_VERIFICATION_ACTION ); ?>" />
						<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
						<?php wp_nonce_field( Neverland_Medusa_Member_Controller::RESEND_VERIFICATION_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
						<button type="submit" class="neverland-medusa-link-button"><?php esc_html_e( '重新寄送驗證信', 'neverland-medusa' ); ?></button>
					</form>
				</p>
			<?php endif; ?>

			<?php echo do_shortcode( '[medusa_order_history]' ); ?>

			<h4><?php esc_html_e( '會員資料', 'neverland-medusa' ); ?></h4>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::UPDATE_PROFILE_ACTION ); ?>" />
				<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
				<?php wp_nonce_field( Neverland_Medusa_Member_Controller::UPDATE_PROFILE_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
				<p><label><?php esc_html_e( '名字', 'neverland-medusa' ); ?><br /><input type="text" name="first_name" value="<?php echo esc_attr( $customer['first_name'] ?? '' ); ?>" autocomplete="given-name" required /></label></p>
				<p><label><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?><br /><input type="text" name="last_name" value="<?php echo esc_attr( $customer['last_name'] ?? '' ); ?>" autocomplete="family-name" /></label></p>
				<p><label><?php esc_html_e( '電話', 'neverland-medusa' ); ?><br /><input type="tel" name="phone" value="<?php echo esc_attr( $customer['phone'] ?? '' ); ?>" autocomplete="tel" /></label></p>
				<button type="submit" class="neverland-medusa-button"><?php esc_html_e( '更新資料', 'neverland-medusa' ); ?></button>
			</form>

			<h4><?php esc_html_e( '收件地址', 'neverland-medusa' ); ?></h4>
			<?php if ( ! empty( $addresses ) ) : ?>
				<ul class="neverland-medusa-member__addresses">
					<?php foreach ( $addresses as $address ) : ?>
						<li>
							<p>
								<?php
								echo esc_html(
									trim( ( $address['first_name'] ?? '' ) . ' ' . ( $address['last_name'] ?? '' ) )
								);
								?>
								<br />
								<?php echo esc_html( $address['address_1'] ?? '' ); ?>
								<br />
								<?php echo esc_html( trim( ( $address['city'] ?? '' ) . ' ' . ( $address['province'] ?? '' ) . ' ' . ( $address['postal_code'] ?? '' ) ) ); ?>
								<?php if ( ! empty( $address['phone'] ) ) : ?>
									<br /><?php echo esc_html( $address['phone'] ); ?>
								<?php endif; ?>
							</p>
							<details>
								<summary><?php esc_html_e( '編輯', 'neverland-medusa' ); ?></summary>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::SAVE_ADDRESS_ACTION ); ?>" />
									<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
									<input type="hidden" name="address_id" value="<?php echo esc_attr( $address['id'] ?? '' ); ?>" />
									<?php wp_nonce_field( Neverland_Medusa_Member_Controller::SAVE_ADDRESS_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
									<p><label><?php esc_html_e( '名字', 'neverland-medusa' ); ?><br /><input type="text" name="first_name" value="<?php echo esc_attr( $address['first_name'] ?? '' ); ?>" required /></label></p>
									<p><label><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?><br /><input type="text" name="last_name" value="<?php echo esc_attr( $address['last_name'] ?? '' ); ?>" /></label></p>
									<p><label><?php esc_html_e( '電話', 'neverland-medusa' ); ?><br /><input type="tel" name="phone" value="<?php echo esc_attr( $address['phone'] ?? '' ); ?>" /></label></p>
									<p><label><?php esc_html_e( '地址', 'neverland-medusa' ); ?><br /><input type="text" name="address_1" value="<?php echo esc_attr( $address['address_1'] ?? '' ); ?>" required /></label></p>
									<p><label><?php esc_html_e( '縣/市', 'neverland-medusa' ); ?><br /><input type="text" name="province" value="<?php echo esc_attr( $address['province'] ?? '' ); ?>" /></label></p>
									<p><label><?php esc_html_e( '鄉鎮市區', 'neverland-medusa' ); ?><br /><input type="text" name="city" value="<?php echo esc_attr( $address['city'] ?? '' ); ?>" /></label></p>
									<p><label><?php esc_html_e( '郵遞區號', 'neverland-medusa' ); ?><br /><input type="text" name="postal_code" value="<?php echo esc_attr( $address['postal_code'] ?? '' ); ?>" /></label></p>
									<button type="submit" class="neverland-medusa-button"><?php esc_html_e( '儲存', 'neverland-medusa' ); ?></button>
								</form>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::DELETE_ADDRESS_ACTION ); ?>" />
									<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
									<input type="hidden" name="address_id" value="<?php echo esc_attr( $address['id'] ?? '' ); ?>" />
									<?php wp_nonce_field( Neverland_Medusa_Member_Controller::DELETE_ADDRESS_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
									<button type="submit" class="neverland-medusa-link-button"><?php esc_html_e( '刪除這筆地址', 'neverland-medusa' ); ?></button>
								</form>
							</details>
						</li>
					<?php endforeach; ?>
				</ul>
			<?php else : ?>
				<p><?php esc_html_e( '尚未新增任何地址。', 'neverland-medusa' ); ?></p>
			<?php endif; ?>

			<details>
				<summary><?php esc_html_e( '新增地址', 'neverland-medusa' ); ?></summary>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::SAVE_ADDRESS_ACTION ); ?>" />
					<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
					<?php wp_nonce_field( Neverland_Medusa_Member_Controller::SAVE_ADDRESS_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
					<p><label><?php esc_html_e( '名字', 'neverland-medusa' ); ?><br /><input type="text" name="first_name" required /></label></p>
					<p><label><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?><br /><input type="text" name="last_name" /></label></p>
					<p><label><?php esc_html_e( '電話', 'neverland-medusa' ); ?><br /><input type="tel" name="phone" /></label></p>
					<p><label><?php esc_html_e( '地址', 'neverland-medusa' ); ?><br /><input type="text" name="address_1" required /></label></p>
					<p><label><?php esc_html_e( '縣/市', 'neverland-medusa' ); ?><br /><input type="text" name="province" /></label></p>
					<p><label><?php esc_html_e( '鄉鎮市區', 'neverland-medusa' ); ?><br /><input type="text" name="city" /></label></p>
					<p><label><?php esc_html_e( '郵遞區號', 'neverland-medusa' ); ?><br /><input type="text" name="postal_code" /></label></p>
					<button type="submit" class="neverland-medusa-button"><?php esc_html_e( '新增地址', 'neverland-medusa' ); ?></button>
				</form>
			</details>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::LOGOUT_ACTION ); ?>" />
				<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
				<?php wp_nonce_field( Neverland_Medusa_Member_Controller::LOGOUT_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
				<button type="submit" class="neverland-medusa-button"><?php esc_html_e( '登出', 'neverland-medusa' ); ?></button>
			</form>
		</section>
	<?php else : ?>
		<div class="neverland-medusa-member__forms">
			<section class="neverland-medusa-member__login">
				<h3><?php esc_html_e( '會員登入', 'neverland-medusa' ); ?></h3>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::LOGIN_ACTION ); ?>" />
					<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
					<?php wp_nonce_field( Neverland_Medusa_Member_Controller::LOGIN_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
					<p><label><?php esc_html_e( 'Email', 'neverland-medusa' ); ?><br /><input type="email" name="email" autocomplete="email" required /></label></p>
					<p><label><?php esc_html_e( '密碼', 'neverland-medusa' ); ?><br /><input type="password" name="password" autocomplete="current-password" required /></label></p>
					<button type="submit" class="neverland-medusa-button"><?php esc_html_e( '登入', 'neverland-medusa' ); ?></button>
				</form>
				<p><a href="<?php echo esc_url( home_url( '/forgot-password/' ) ); ?>"><?php esc_html_e( '忘記密碼？', 'neverland-medusa' ); ?></a></p>
			</section>

			<section class="neverland-medusa-member__register">
				<h3><?php esc_html_e( '註冊會員', 'neverland-medusa' ); ?></h3>
				<p><?php esc_html_e( '在這裡註冊後會直接建立 Medusa 會員，仍可使用訪客結帳。', 'neverland-medusa' ); ?></p>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::REGISTER_ACTION ); ?>" />
					<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
					<?php wp_nonce_field( Neverland_Medusa_Member_Controller::REGISTER_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
					<p><label><?php esc_html_e( '名字', 'neverland-medusa' ); ?><br /><input type="text" name="first_name" autocomplete="given-name" required /></label></p>
					<p><label><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?><br /><input type="text" name="last_name" autocomplete="family-name" /></label></p>
					<p><label><?php esc_html_e( 'Email', 'neverland-medusa' ); ?><br /><input type="email" name="email" autocomplete="email" required /></label></p>
					<p><label><?php esc_html_e( '密碼（至少 8 個字元）', 'neverland-medusa' ); ?><br /><input type="password" name="password" autocomplete="new-password" minlength="8" required /></label></p>
					<p><label><?php esc_html_e( '再次輸入密碼', 'neverland-medusa' ); ?><br /><input type="password" name="password_confirm" autocomplete="new-password" minlength="8" required /></label></p>
					<button type="submit" class="neverland-medusa-button"><?php esc_html_e( '建立會員', 'neverland-medusa' ); ?></button>
				</form>
			</section>
		</div>
	<?php endif; ?>
</div>
