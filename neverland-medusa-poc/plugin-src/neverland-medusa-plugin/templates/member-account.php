<?php
/**
 * Medusa-backed member account and authentication forms.
 *
 * Expects `$addresses` (array of Medusa Store API address objects, fetched
 * by Neverland_Medusa_Member_Controller::render_account() alongside
 * `$customer`) in addition to the pre-existing `$customer`/`$token`/
 * `$notice`/`$notice_msg`/`$redirect_to` variables.
 *
 * Markup rebuilt to reuse WooCommerce's own account-page CSS classes
 * (`#customer_login` + `.col-1`/`.col-2`, `.woocommerce-form-row`/
 * `.form-row`, `.woocommerce-Input`, `.woocommerce-button`,
 * `.woocommerce-MyAccount-content`, `.addresses .woocommerce-Address`)
 * instead of the plugin's own unstyled `neverland-medusa-member__*`
 * classes — same trick `templates/cart.php` already uses successfully.
 * The `#customer_login` two-column layout only actually floats side by
 * side with the theme's `account-side-style` body class present, which
 * `class-checkout-assets.php::add_woocommerce_body_classes()` now adds
 * for this page type. Confirmed real class names/structure against
 * `themes/oceanwp/assets/css/woo/woocommerce.css`.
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
	'order_claim_submitted' => __( '若該訂單與 Email 相符，認領連結已寄至該筆訂單的原始信箱。', 'neverland-medusa' ),
	'password_changed'     => __( '密碼已更新。', 'neverland-medusa' ),
	'coupon_claimed'       => __( '優惠券已加入您的錢包。', 'neverland-medusa' ),
);
?>
<div class="woocommerce woocommerce-account neverland-medusa-member">
	<?php if ( 'error' === $notice && $notice_msg ) : ?>
		<div class="woocommerce-error" role="alert"><?php echo esc_html( neverland_medusa_member_notice_message( $notice_msg ) ); ?></div>
	<?php elseif ( isset( $messages[ $notice ] ) ) : ?>
		<div class="woocommerce-message" role="alert"><?php echo esc_html( $messages[ $notice ] ); ?></div>
	<?php endif; ?>

	<?php if ( $customer ) : ?>
		<?php
		$valid_tabs = array( 'dashboard', 'orders', 'coupons', 'profile', 'password', 'addresses' );
		$active_tab = isset( $_GET['nvmd_tab'] ) ? sanitize_key( wp_unslash( $_GET['nvmd_tab'] ) ) : 'dashboard'; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only tab selector, not a state change.
		if ( ! in_array( $active_tab, $valid_tabs, true ) ) {
			$active_tab = 'dashboard';
		}

		$tab_url = function ( string $tab ) {
			return add_query_arg( 'nvmd_tab', $tab, home_url( '/my-account/' ) );
		};

		$tab_labels = array(
			'dashboard' => __( '總覽', 'neverland-medusa' ),
			'orders'    => __( '訂單記錄', 'neverland-medusa' ),
			'coupons'   => __( '優惠券', 'neverland-medusa' ),
			'profile'   => __( '會員資料', 'neverland-medusa' ),
			'password'  => __( '更改密碼', 'neverland-medusa' ),
			'addresses' => __( '收件地址', 'neverland-medusa' ),
		);
		?>
		<div class="nvmd-account-layout<?php echo 'orders' === $active_tab ? ' nvmd-account-layout--wide-content' : ''; ?>">
			<nav class="woocommerce-MyAccount-navigation">
				<ul>
					<?php foreach ( $tab_labels as $tab_key => $label ) : ?>
						<li class="woocommerce-MyAccount-navigation-link woocommerce-MyAccount-navigation-link--<?php echo 'dashboard' === $tab_key ? 'dashboard' : ( 'orders' === $tab_key ? 'orders' : ( 'addresses' === $tab_key ? 'edit-address' : 'edit-account' ) ); ?><?php echo $active_tab === $tab_key ? ' is-active' : ''; ?>">
							<a href="<?php echo esc_url( $tab_url( $tab_key ) ); ?>"><?php echo esc_html( $label ); ?></a>
						</li>
					<?php endforeach; ?>
					<li class="woocommerce-MyAccount-navigation-link woocommerce-MyAccount-navigation-link--customer-logout">
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
							<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::LOGOUT_ACTION ); ?>" />
							<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
							<?php wp_nonce_field( Neverland_Medusa_Member_Controller::LOGOUT_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
							<button type="submit"><?php esc_html_e( '登出', 'neverland-medusa' ); ?></button>
						</form>
					</li>
				</ul>
			</nav>

			<div class="woocommerce-MyAccount-content nvmd-account-card">
				<?php if ( 'dashboard' === $active_tab ) : ?>
					<div class="nvmd-account-section nvmd-account-header">
						<div class="nvmd-account-header__identity">
							<p class="nvmd-account-header__name">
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
							<p class="nvmd-account-header__email"><?php echo esc_html( $customer['email'] ?? '' ); ?></p>
						</div>
					</div>

					<?php if ( empty( $customer['metadata']['email_verified_at'] ) ) : ?>
						<div class="nvmd-account-section">
							<div class="woocommerce-info nvmd-account-notice" role="alert">
								<span><?php esc_html_e( '您的 Email 尚未驗證。', 'neverland-medusa' ); ?></span>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::RESEND_VERIFICATION_ACTION ); ?>" />
									<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
									<?php wp_nonce_field( Neverland_Medusa_Member_Controller::RESEND_VERIFICATION_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
									<button type="submit" class="woocommerce-button button"><?php esc_html_e( '重新寄送驗證信', 'neverland-medusa' ); ?></button>
								</form>
							</div>
						</div>
					<?php endif; ?>

				<?php elseif ( 'orders' === $active_tab ) : ?>
					<div class="nvmd-account-section">
						<?php echo do_shortcode( '[medusa_order_history]' ); ?>
					</div>

				<?php elseif ( 'coupons' === $active_tab ) : ?>
					<div class="nvmd-account-section">
						<?php echo do_shortcode( '[medusa_coupon_wallet]' ); ?>
					</div>

				<?php elseif ( 'profile' === $active_tab ) : ?>
					<div class="nvmd-account-section">
						<h2 id="nvmd-profile"><?php esc_html_e( '會員資料', 'neverland-medusa' ); ?></h2>
						<form class="woocommerce-EditAccountForm edit-account" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
							<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::UPDATE_PROFILE_ACTION ); ?>" />
							<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
							<?php wp_nonce_field( Neverland_Medusa_Member_Controller::UPDATE_PROFILE_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
							<p class="woocommerce-form-row woocommerce-form-row--first form-row form-row-first">
								<label for="first_name"><?php esc_html_e( '名字', 'neverland-medusa' ); ?></label>
								<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" id="first_name" name="first_name" value="<?php echo esc_attr( $customer['first_name'] ?? '' ); ?>" autocomplete="given-name" required />
							</p>
							<p class="woocommerce-form-row woocommerce-form-row--last form-row form-row-last">
								<label for="last_name"><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?></label>
								<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" id="last_name" name="last_name" value="<?php echo esc_attr( $customer['last_name'] ?? '' ); ?>" autocomplete="family-name" />
							</p>
							<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
								<label for="phone"><?php esc_html_e( '電話', 'neverland-medusa' ); ?></label>
								<input type="tel" class="woocommerce-Input woocommerce-Input--text input-text" id="phone" name="phone" value="<?php echo esc_attr( $customer['phone'] ?? '' ); ?>" autocomplete="tel" />
							</p>
							<p>
								<button type="submit" class="woocommerce-Button button"><?php esc_html_e( '更新資料', 'neverland-medusa' ); ?></button>
							</p>
						</form>
					</div>

				<?php elseif ( 'password' === $active_tab ) : ?>
					<div class="nvmd-account-section">
						<h2 id="nvmd-password"><?php esc_html_e( '更改密碼', 'neverland-medusa' ); ?></h2>
						<form class="woocommerce-EditAccountForm" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
							<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::UPDATE_PASSWORD_ACTION ); ?>" />
							<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
							<?php wp_nonce_field( Neverland_Medusa_Member_Controller::UPDATE_PASSWORD_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
							<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
								<label for="current_password"><?php esc_html_e( '目前密碼', 'neverland-medusa' ); ?></label>
								<input type="password" class="woocommerce-Input woocommerce-Input--text input-text" id="current_password" name="current_password" autocomplete="current-password" required />
							</p>
							<p class="woocommerce-form-row woocommerce-form-row--first form-row form-row-first">
								<label for="new_password"><?php esc_html_e( '新密碼（至少 8 個字元）', 'neverland-medusa' ); ?></label>
								<input type="password" class="woocommerce-Input woocommerce-Input--text input-text" id="new_password" name="new_password" autocomplete="new-password" minlength="8" required />
							</p>
							<p class="woocommerce-form-row woocommerce-form-row--last form-row form-row-last">
								<label for="new_password_confirm"><?php esc_html_e( '再次輸入新密碼', 'neverland-medusa' ); ?></label>
								<input type="password" class="woocommerce-Input woocommerce-Input--text input-text" id="new_password_confirm" name="new_password_confirm" autocomplete="new-password" minlength="8" required />
							</p>
							<p>
								<button type="submit" class="woocommerce-Button button"><?php esc_html_e( '更改密碼', 'neverland-medusa' ); ?></button>
							</p>
						</form>
					</div>

				<?php else : ?>
					<div class="nvmd-account-section">
			<h2><?php esc_html_e( '收件地址', 'neverland-medusa' ); ?></h2>
			<?php if ( ! empty( $addresses ) ) : ?>
				<div class="addresses">
					<?php foreach ( $addresses as $address ) : ?>
						<address class="woocommerce-Address">
							<header class="woocommerce-Address-title title">
								<h3>
									<?php
									echo esc_html(
										trim( ( $address['first_name'] ?? '' ) . ' ' . ( $address['last_name'] ?? '' ) )
									);
									?>
								</h3>
							</header>
							<p>
								<?php echo esc_html( $address['address_1'] ?? '' ); ?>
								<br />
								<?php echo esc_html( trim( ( $address['city'] ?? '' ) . ' ' . ( $address['province'] ?? '' ) . ' ' . ( $address['postal_code'] ?? '' ) ) ); ?>
								<?php if ( ! empty( $address['phone'] ) ) : ?>
									<br /><?php echo esc_html( $address['phone'] ); ?>
								<?php endif; ?>
							</p>
							<details>
								<summary class="woocommerce-Button button"><?php esc_html_e( '編輯', 'neverland-medusa' ); ?></summary>
								<form class="woocommerce-address-fields" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::SAVE_ADDRESS_ACTION ); ?>" />
									<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
									<input type="hidden" name="address_id" value="<?php echo esc_attr( $address['id'] ?? '' ); ?>" />
									<?php wp_nonce_field( Neverland_Medusa_Member_Controller::SAVE_ADDRESS_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
									<p class="woocommerce-form-row form-row form-row-first">
										<label><?php esc_html_e( '名字', 'neverland-medusa' ); ?></label>
										<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="first_name" value="<?php echo esc_attr( $address['first_name'] ?? '' ); ?>" required />
									</p>
									<p class="woocommerce-form-row form-row form-row-last">
										<label><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?></label>
										<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="last_name" value="<?php echo esc_attr( $address['last_name'] ?? '' ); ?>" />
									</p>
									<p class="woocommerce-form-row form-row form-row-wide">
										<label><?php esc_html_e( '電話', 'neverland-medusa' ); ?></label>
										<input type="tel" class="woocommerce-Input woocommerce-Input--text input-text" name="phone" value="<?php echo esc_attr( $address['phone'] ?? '' ); ?>" />
									</p>
									<p class="woocommerce-form-row form-row form-row-wide">
										<label><?php esc_html_e( '地址', 'neverland-medusa' ); ?></label>
										<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="address_1" value="<?php echo esc_attr( $address['address_1'] ?? '' ); ?>" required />
									</p>
									<p class="woocommerce-form-row form-row form-row-first">
										<label><?php esc_html_e( '縣/市', 'neverland-medusa' ); ?></label>
										<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="province" value="<?php echo esc_attr( $address['province'] ?? '' ); ?>" />
									</p>
									<p class="woocommerce-form-row form-row form-row-last">
										<label><?php esc_html_e( '鄉鎮市區', 'neverland-medusa' ); ?></label>
										<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="city" value="<?php echo esc_attr( $address['city'] ?? '' ); ?>" />
									</p>
									<p class="woocommerce-form-row form-row form-row-wide">
										<label><?php esc_html_e( '郵遞區號', 'neverland-medusa' ); ?></label>
										<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="postal_code" value="<?php echo esc_attr( $address['postal_code'] ?? '' ); ?>" />
									</p>
									<p>
										<button type="submit" class="woocommerce-Button button"><?php esc_html_e( '儲存', 'neverland-medusa' ); ?></button>
									</p>
								</form>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
									<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::DELETE_ADDRESS_ACTION ); ?>" />
									<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
									<input type="hidden" name="address_id" value="<?php echo esc_attr( $address['id'] ?? '' ); ?>" />
									<?php wp_nonce_field( Neverland_Medusa_Member_Controller::DELETE_ADDRESS_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
									<button type="submit" class="woocommerce-Button button"><?php esc_html_e( '刪除這筆地址', 'neverland-medusa' ); ?></button>
								</form>
							</details>
						</address>
					<?php endforeach; ?>
				</div>
			<?php else : ?>
				<p><?php esc_html_e( '尚未新增任何地址。', 'neverland-medusa' ); ?></p>
			<?php endif; ?>

			<details>
				<summary class="woocommerce-Button button"><?php esc_html_e( '新增地址', 'neverland-medusa' ); ?></summary>
				<form class="woocommerce-address-fields" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::SAVE_ADDRESS_ACTION ); ?>" />
					<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
					<?php wp_nonce_field( Neverland_Medusa_Member_Controller::SAVE_ADDRESS_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
					<p class="woocommerce-form-row form-row form-row-first">
						<label><?php esc_html_e( '名字', 'neverland-medusa' ); ?></label>
						<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="first_name" required />
					</p>
					<p class="woocommerce-form-row form-row form-row-last">
						<label><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?></label>
						<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="last_name" />
					</p>
					<p class="woocommerce-form-row form-row form-row-wide">
						<label><?php esc_html_e( '電話', 'neverland-medusa' ); ?></label>
						<input type="tel" class="woocommerce-Input woocommerce-Input--text input-text" name="phone" />
					</p>
					<p class="woocommerce-form-row form-row form-row-wide">
						<label><?php esc_html_e( '地址', 'neverland-medusa' ); ?></label>
						<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="address_1" required />
					</p>
					<p class="woocommerce-form-row form-row form-row-first">
						<label><?php esc_html_e( '縣/市', 'neverland-medusa' ); ?></label>
						<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="province" />
					</p>
					<p class="woocommerce-form-row form-row form-row-last">
						<label><?php esc_html_e( '鄉鎮市區', 'neverland-medusa' ); ?></label>
						<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="city" />
					</p>
					<p class="woocommerce-form-row form-row form-row-wide">
						<label><?php esc_html_e( '郵遞區號', 'neverland-medusa' ); ?></label>
						<input type="text" class="woocommerce-Input woocommerce-Input--text input-text" name="postal_code" />
					</p>
					<p>
						<button type="submit" class="woocommerce-Button button"><?php esc_html_e( '新增地址', 'neverland-medusa' ); ?></button>
					</p>
				</form>
			</details>
			</div>
			<?php endif; ?>
		</div>
	</div>
	<?php else : ?>
		<?php $register_view = isset( $_GET['nvmd_auth'] ) && 'register' === sanitize_key( wp_unslash( $_GET['nvmd_auth'] ) ); ?>
		<div id="customer_login" class="nvmd-auth-single">
			<?php if ( ! $register_view ) : ?>
			<div class="col-1">
				<h2><?php esc_html_e( '會員登入', 'neverland-medusa' ); ?></h2>
				<form class="woocommerce-form woocommerce-form-login login" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::LOGIN_ACTION ); ?>" />
					<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
					<?php wp_nonce_field( Neverland_Medusa_Member_Controller::LOGIN_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
					<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
						<label for="login-email" class="woocommerce-form__label"><?php esc_html_e( 'Email', 'neverland-medusa' ); ?></label>
						<input type="email" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="login-email" name="email" autocomplete="email" required />
					</p>
					<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
						<label for="login-password" class="woocommerce-form__label"><?php esc_html_e( '密碼', 'neverland-medusa' ); ?></label>
						<input type="password" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="login-password" name="password" autocomplete="current-password" required />
					</p>
					<p class="woocommerce-form-row form-row">
						<button type="submit" class="woocommerce-button button woocommerce-form-login__submit"><?php esc_html_e( '登入', 'neverland-medusa' ); ?></button>
					</p>
					<p class="lost_password">
						<a href="<?php echo esc_url( home_url( '/forgot-password/' ) ); ?>"><?php esc_html_e( '忘記密碼？', 'neverland-medusa' ); ?></a>
					</p>
				</form>
				<p class="nvmd-auth-switch">還沒有帳號？ <a href="<?php echo esc_url( add_query_arg( 'nvmd_auth', 'register', home_url( '/my-account/' ) ) ); ?>">建立會員</a></p>
			</div>

			<?php else : ?>
			<div class="col-2">
				<h2><?php esc_html_e( '註冊會員', 'neverland-medusa' ); ?></h2>
				<form class="woocommerce-form woocommerce-form-register register" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Medusa_Member_Controller::REGISTER_ACTION ); ?>" />
					<input type="hidden" name="redirect_to" value="<?php echo esc_url( $redirect_to ); ?>" />
					<?php wp_nonce_field( Neverland_Medusa_Member_Controller::REGISTER_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD ); ?>
					<p><?php esc_html_e( '在這裡註冊後會直接建立 Neverland 會員，仍可使用訪客結帳。', 'neverland-medusa' ); ?></p>
					<p class="woocommerce-form-row woocommerce-form-row--first form-row form-row-first">
						<label for="register-first-name" class="woocommerce-form__label"><?php esc_html_e( '名字', 'neverland-medusa' ); ?></label>
						<input type="text" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="register-first-name" name="first_name" autocomplete="given-name" required />
					</p>
					<p class="woocommerce-form-row woocommerce-form-row--last form-row form-row-last">
						<label for="register-last-name" class="woocommerce-form__label"><?php esc_html_e( '姓氏', 'neverland-medusa' ); ?></label>
						<input type="text" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="register-last-name" name="last_name" autocomplete="family-name" />
					</p>
					<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
						<label for="register-email" class="woocommerce-form__label"><?php esc_html_e( 'Email', 'neverland-medusa' ); ?></label>
						<input type="email" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="register-email" name="email" autocomplete="email" required />
					</p>
					<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
						<label for="register-password" class="woocommerce-form__label"><?php esc_html_e( '密碼（至少 8 個字元）', 'neverland-medusa' ); ?></label>
						<input type="password" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="register-password" name="password" autocomplete="new-password" minlength="8" required />
					</p>
					<p class="woocommerce-form-row woocommerce-form-row--wide form-row form-row-wide">
						<label for="register-password-confirm" class="woocommerce-form__label"><?php esc_html_e( '再次輸入密碼', 'neverland-medusa' ); ?></label>
						<input type="password" class="woocommerce-Input woocommerce-form__input woocommerce-Input--text input-text" id="register-password-confirm" name="password_confirm" autocomplete="new-password" minlength="8" required />
					</p>
					<p class="woocommerce-form-row form-row">
						<button type="submit" class="woocommerce-Button woocommerce-button button woocommerce-form-register__submit"><?php esc_html_e( '建立會員', 'neverland-medusa' ); ?></button>
					</p>
				</form>
				<p class="nvmd-auth-switch">已經有帳號？ <a href="<?php echo esc_url( home_url( '/my-account/' ) ); ?>">返回登入</a></p>
			</div>
			<?php endif; ?>
		</div>
	<?php endif; ?>
</div>
