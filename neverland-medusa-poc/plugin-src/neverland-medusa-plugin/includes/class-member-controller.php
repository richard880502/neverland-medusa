<?php
/**
 * Medusa-backed customer registration, login, logout, and account UI.
 * WordPress renders the forms; Medusa remains the source of truth.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Member_Controller {

	const LOGIN_ACTION              = 'nvmd_member_login';
	const REGISTER_ACTION           = 'nvmd_member_register';
	const LOGOUT_ACTION             = 'nvmd_member_logout';
	const FORGOT_PASSWORD_ACTION    = 'nvmd_member_forgot_password';
	const RESET_PASSWORD_ACTION     = 'nvmd_member_reset_password';
	const RESEND_VERIFICATION_ACTION = 'nvmd_member_resend_verification';
	const UPDATE_PROFILE_ACTION     = 'nvmd_member_update_profile';
	const SAVE_ADDRESS_ACTION       = 'nvmd_member_save_address';
	const DELETE_ADDRESS_ACTION     = 'nvmd_member_delete_address';
	const CLAIM_ORDER_ACTION        = 'nvmd_member_claim_order';
	const NONCE_FIELD        = 'nvmd_member_nonce';
	const RATE_LIMIT_MAX     = 8;
	const RATE_LIMIT_WINDOW  = 10 * MINUTE_IN_SECONDS;

	/** @var Neverland_Medusa_Client */
	private $client;

	/** @var Neverland_Medusa_Member_Session */
	private $session;

	public function __construct() {
		$this->client  = new Neverland_Medusa_Client();
		$this->session = new Neverland_Medusa_Member_Session();

		add_shortcode( 'medusa_member_account', array( $this, 'render_account' ) );
		add_shortcode( 'medusa_member', array( $this, 'render_account' ) );
		add_shortcode( 'medusa_forgot_password', array( $this, 'render_forgot_password' ) );
		add_shortcode( 'medusa_reset_password', array( $this, 'render_reset_password' ) );
		add_shortcode( 'medusa_verify_email', array( $this, 'render_verify_email' ) );

		add_action( 'admin_post_nopriv_' . self::LOGIN_ACTION, array( $this, 'handle_login' ) );
		add_action( 'admin_post_nopriv_' . self::REGISTER_ACTION, array( $this, 'handle_register' ) );
		add_action( 'admin_post_' . self::LOGOUT_ACTION, array( $this, 'handle_logout' ) );
		add_action( 'admin_post_nopriv_' . self::LOGOUT_ACTION, array( $this, 'handle_logout' ) );

		add_action( 'admin_post_nopriv_' . self::FORGOT_PASSWORD_ACTION, array( $this, 'handle_forgot_password' ) );
		add_action( 'admin_post_' . self::FORGOT_PASSWORD_ACTION, array( $this, 'handle_forgot_password' ) );
		add_action( 'admin_post_nopriv_' . self::RESET_PASSWORD_ACTION, array( $this, 'handle_reset_password' ) );
		add_action( 'admin_post_' . self::RESET_PASSWORD_ACTION, array( $this, 'handle_reset_password' ) );

		// 以下四個動作都要求已登入——同時掛 priv/nopriv 兩個 hook，未登入的
		// 訪客一樣會被導向 handler，由 handler 自己檢查 session 是否存在並
		// 導回錯誤訊息，而不是讓 WordPress 對未登入使用者回一個原生 403，
		// 這樣才能沿用既有的 redirect_with_error() 提示風格。
		add_action( 'admin_post_' . self::RESEND_VERIFICATION_ACTION, array( $this, 'handle_resend_verification' ) );
		add_action( 'admin_post_nopriv_' . self::RESEND_VERIFICATION_ACTION, array( $this, 'handle_resend_verification' ) );
		add_action( 'admin_post_' . self::UPDATE_PROFILE_ACTION, array( $this, 'handle_update_profile' ) );
		add_action( 'admin_post_nopriv_' . self::UPDATE_PROFILE_ACTION, array( $this, 'handle_update_profile' ) );
		add_action( 'admin_post_' . self::SAVE_ADDRESS_ACTION, array( $this, 'handle_save_address' ) );
		add_action( 'admin_post_nopriv_' . self::SAVE_ADDRESS_ACTION, array( $this, 'handle_save_address' ) );
		add_action( 'admin_post_' . self::DELETE_ADDRESS_ACTION, array( $this, 'handle_delete_address' ) );
		add_action( 'admin_post_nopriv_' . self::DELETE_ADDRESS_ACTION, array( $this, 'handle_delete_address' ) );
		add_action( 'admin_post_' . self::CLAIM_ORDER_ACTION, array( $this, 'handle_claim_order' ) );
		add_action( 'admin_post_nopriv_' . self::CLAIM_ORDER_ACTION, array( $this, 'handle_claim_order' ) );
	}

	public function render_account(): string {
		wp_enqueue_style( 'neverland-medusa-widget' );

		$token     = $this->session->get_token();
		$customer  = null;
		$addresses = array();

		if ( $token ) {
			$result = $this->client->get_current_customer( $token );
			if ( ! empty( $result['customer'] ) ) {
				$customer = $result['customer'];

				$address_result = $this->client->list_addresses( $token );
				if ( ! empty( $address_result['addresses'] ) && is_array( $address_result['addresses'] ) ) {
					$addresses = $address_result['addresses'];
				}
			} elseif ( ! empty( $result['code'] ) && in_array( (int) $result['code'], array( 401, 404 ), true ) ) {
				// 401：token 過期。404：token 簽章仍有效，但指向的顧客帳號
				// 已經被刪除（見 class-cart-controller.php::maybe_attach_member()
				// 同一份說明）——兩種情況都是「這個帳號回不去了」，一樣要清掉
				// session 讓畫面顯示成未登入，而不是卡著一個永遠讀不到資料的
				// 舊 token。
				$this->session->destroy();
				$token = '';
			}
		}

		$notice     = isset( $_GET['nvmd_member_notice'] ) ? sanitize_key( wp_unslash( $_GET['nvmd_member_notice'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$notice_msg = isset( $_GET['nvmd_member_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_member_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$redirect_to = $this->current_url();

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/member-account.php';
		return (string) ob_get_clean();
	}

	public function handle_login() {
		$this->verify_request( self::LOGIN_ACTION );

		$email       = isset( $_POST['email'] ) ? sanitize_email( wp_unslash( $_POST['email'] ) ) : '';
		$password    = isset( $_POST['password'] ) ? (string) wp_unslash( $_POST['password'] ) : '';
		$redirect_to = $this->redirect_target();

		if ( ! is_email( $email ) || '' === $password ) {
			$this->redirect_with_error( $redirect_to, __( '請輸入正確的 Email 與密碼。', 'neverland-medusa' ) );
		}

		if ( ! $this->consume_rate_limit( $email ) ) {
			$this->redirect_with_error( $redirect_to, __( '登入嘗試次數過多，請十分鐘後再試。', 'neverland-medusa' ) );
		}

		$result = $this->client->login_customer( $email, $password );
		if ( ! empty( $result['error'] ) || empty( $result['token'] ) ) {
			$this->redirect_with_error( $redirect_to, __( 'Email 或密碼不正確。', 'neverland-medusa' ) );
		}

		if ( ! empty( $result['verification_required'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '請先完成 Email 驗證後再登入。', 'neverland-medusa' ) );
		}

		if ( ! $this->session->start( $result['token'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '無法建立安全登入狀態，請稍後再試。', 'neverland-medusa' ) );
		}

		$this->transfer_current_cart( $result['token'] );
		$this->clear_rate_limit( $email );
		$this->redirect_with_notice( $redirect_to, 'logged_in' );
	}

	public function handle_register() {
		$this->verify_request( self::REGISTER_ACTION );

		$email       = isset( $_POST['email'] ) ? sanitize_email( wp_unslash( $_POST['email'] ) ) : '';
		$password    = isset( $_POST['password'] ) ? (string) wp_unslash( $_POST['password'] ) : '';
		$confirm     = isset( $_POST['password_confirm'] ) ? (string) wp_unslash( $_POST['password_confirm'] ) : '';
		$first_name  = isset( $_POST['first_name'] ) ? sanitize_text_field( wp_unslash( $_POST['first_name'] ) ) : '';
		$last_name   = isset( $_POST['last_name'] ) ? sanitize_text_field( wp_unslash( $_POST['last_name'] ) ) : '';
		$redirect_to = $this->redirect_target();

		if ( ! is_email( $email ) || '' === $first_name ) {
			$this->redirect_with_error( $redirect_to, __( '請填寫姓名與正確的 Email。', 'neverland-medusa' ) );
		}

		if ( strlen( $password ) < 8 ) {
			$this->redirect_with_error( $redirect_to, __( '密碼至少需要 8 個字元。', 'neverland-medusa' ) );
		}

		if ( $password !== $confirm ) {
			$this->redirect_with_error( $redirect_to, __( '兩次輸入的密碼不一致。', 'neverland-medusa' ) );
		}

		if ( ! $this->consume_rate_limit( $email ) ) {
			$this->redirect_with_error( $redirect_to, __( '註冊嘗試次數過多，請十分鐘後再試。', 'neverland-medusa' ) );
		}

		$result = $this->client->register_customer( $email, $password, $first_name, $last_name );
		if ( ! empty( $result['error'] ) || empty( $result['token'] ) ) {
			$message = ! empty( $result['code'] ) && 409 === (int) $result['code']
				? __( '這個 Email 已經註冊，請直接登入或使用忘記密碼。', 'neverland-medusa' )
				: ( $result['message'] ?? __( '目前無法完成註冊，請稍後再試。', 'neverland-medusa' ) );
			$this->redirect_with_error( $redirect_to, $message );
		}

		if ( ! $this->session->start( $result['token'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '帳號已建立，但無法建立安全登入狀態，請改用登入表單。', 'neverland-medusa' ) );
		}

		$this->transfer_current_cart( $result['token'] );
		$this->clear_rate_limit( $email );

		// 只寄驗證信、不擋登入（已跟使用者確認的決定）——失敗不影響註冊本身
		// 是否成功，帳號頁本來就有「重新寄送」可以補救，不值得為此中斷流程。
		$this->client->request_email_verification( $result['token'], $email );

		$this->redirect_with_notice( $redirect_to, 'registered' );
	}

	public function handle_logout() {
		$this->verify_request( self::LOGOUT_ACTION );
		$this->session->destroy();
		$this->clear_cart_cookie();
		$this->redirect_with_notice( $this->redirect_target(), 'logged_out' );
	}

	public function handle_forgot_password() {
		$this->verify_request( self::FORGOT_PASSWORD_ACTION );

		$email       = isset( $_POST['email'] ) ? sanitize_email( wp_unslash( $_POST['email'] ) ) : '';
		$redirect_to = $this->redirect_target();

		if ( ! is_email( $email ) ) {
			$this->redirect_with_error( $redirect_to, __( '請輸入正確的 Email。', 'neverland-medusa' ) );
		}

		if ( ! $this->consume_rate_limit( $email ) ) {
			$this->redirect_with_error( $redirect_to, __( '請求次數過多，請十分鐘後再試。', 'neverland-medusa' ) );
		}

		// 不管 Medusa 回什麼都顯示同一句話——Medusa 自己的 API 刻意不洩漏帳號
		// 是否存在（永遠回 201），這裡不能又把這個資安設計繞過去。
		$this->client->request_password_reset( $email );

		$this->redirect_with_notice( $redirect_to, 'password_reset_sent' );
	}

	public function handle_reset_password() {
		$this->verify_request( self::RESET_PASSWORD_ACTION );

		$token       = isset( $_POST['token'] ) ? (string) wp_unslash( $_POST['token'] ) : '';
		$password    = isset( $_POST['password'] ) ? (string) wp_unslash( $_POST['password'] ) : '';
		$confirm     = isset( $_POST['password_confirm'] ) ? (string) wp_unslash( $_POST['password_confirm'] ) : '';
		$redirect_to = $this->redirect_target();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '重設密碼連結無效或已過期，請重新申請。', 'neverland-medusa' ) );
		}

		if ( strlen( $password ) < 8 ) {
			$this->redirect_with_error( $redirect_to, __( '密碼至少需要 8 個字元。', 'neverland-medusa' ) );
		}

		if ( $password !== $confirm ) {
			$this->redirect_with_error( $redirect_to, __( '兩次輸入的密碼不一致。', 'neverland-medusa' ) );
		}

		$result = $this->client->set_new_password( $token, $password );
		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '重設密碼連結無效或已過期，請重新申請。', 'neverland-medusa' ) );
		}

		$this->redirect_with_notice( home_url( '/my-account/' ), 'password_reset_done' );
	}

	public function handle_resend_verification() {
		$this->verify_request( self::RESEND_VERIFICATION_ACTION );

		$redirect_to = $this->redirect_target();
		$token       = $this->session->get_token();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '請先登入。', 'neverland-medusa' ) );
		}

		$customer_result = $this->client->get_current_customer( $token );
		$email           = $customer_result['customer']['email'] ?? '';

		if ( '' === $email ) {
			$this->redirect_with_error( $redirect_to, __( '無法取得帳號資訊，請重新登入後再試。', 'neverland-medusa' ) );
		}

		if ( ! $this->consume_rate_limit( 'resend_verify_' . $email ) ) {
			$this->redirect_with_error( $redirect_to, __( '請求次數過多，請十分鐘後再試。', 'neverland-medusa' ) );
		}

		$result = $this->client->request_email_verification( $token, $email );
		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '重新寄送失敗，請稍後再試。', 'neverland-medusa' ) );
		}

		$this->redirect_with_notice( $redirect_to, 'verification_sent' );
	}

	public function handle_update_profile() {
		$this->verify_request( self::UPDATE_PROFILE_ACTION );

		$redirect_to = $this->redirect_target();
		$token       = $this->session->get_token();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '請先登入。', 'neverland-medusa' ) );
		}

		$first_name = isset( $_POST['first_name'] ) ? sanitize_text_field( wp_unslash( $_POST['first_name'] ) ) : '';
		$last_name  = isset( $_POST['last_name'] ) ? sanitize_text_field( wp_unslash( $_POST['last_name'] ) ) : '';
		$phone      = isset( $_POST['phone'] ) ? sanitize_text_field( wp_unslash( $_POST['phone'] ) ) : '';

		if ( '' === $first_name ) {
			$this->redirect_with_error( $redirect_to, __( '請填寫姓名。', 'neverland-medusa' ) );
		}

		$result = $this->client->update_customer(
			$token,
			array(
				'first_name' => $first_name,
				'last_name'  => $last_name,
				'phone'      => $phone,
			)
		);

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '更新資料失敗，請稍後再試。', 'neverland-medusa' ) );
		}

		$this->redirect_with_notice( $redirect_to, 'profile_updated' );
	}

	public function handle_save_address() {
		$this->verify_request( self::SAVE_ADDRESS_ACTION );

		$redirect_to = $this->redirect_target();
		$token       = $this->session->get_token();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '請先登入。', 'neverland-medusa' ) );
		}

		$address_id = isset( $_POST['address_id'] ) ? sanitize_text_field( wp_unslash( $_POST['address_id'] ) ) : '';

		$payload = array(
			'first_name'   => isset( $_POST['first_name'] ) ? sanitize_text_field( wp_unslash( $_POST['first_name'] ) ) : '',
			'last_name'    => isset( $_POST['last_name'] ) ? sanitize_text_field( wp_unslash( $_POST['last_name'] ) ) : '',
			'phone'        => isset( $_POST['phone'] ) ? sanitize_text_field( wp_unslash( $_POST['phone'] ) ) : '',
			'address_1'    => isset( $_POST['address_1'] ) ? sanitize_text_field( wp_unslash( $_POST['address_1'] ) ) : '',
			'city'         => isset( $_POST['city'] ) ? sanitize_text_field( wp_unslash( $_POST['city'] ) ) : '',
			'province'     => isset( $_POST['province'] ) ? sanitize_text_field( wp_unslash( $_POST['province'] ) ) : '',
			'postal_code'  => isset( $_POST['postal_code'] ) ? sanitize_text_field( wp_unslash( $_POST['postal_code'] ) ) : '',
			'country_code' => 'tw',
		);

		if ( '' === $payload['first_name'] || '' === $payload['address_1'] ) {
			$this->redirect_with_error( $redirect_to, __( '請填寫姓名與地址。', 'neverland-medusa' ) );
		}

		$result = '' !== $address_id
			? $this->client->update_address( $token, $address_id, $payload )
			: $this->client->create_address( $token, $payload );

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '儲存地址失敗，請稍後再試。', 'neverland-medusa' ) );
		}

		$this->redirect_with_notice( $redirect_to, 'address_saved' );
	}

	public function handle_delete_address() {
		$this->verify_request( self::DELETE_ADDRESS_ACTION );

		$redirect_to = $this->redirect_target();
		$token       = $this->session->get_token();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '請先登入。', 'neverland-medusa' ) );
		}

		$address_id = isset( $_POST['address_id'] ) ? sanitize_text_field( wp_unslash( $_POST['address_id'] ) ) : '';
		if ( '' === $address_id ) {
			$this->redirect_with_error( $redirect_to, __( '找不到這筆地址。', 'neverland-medusa' ) );
		}

		$result = $this->client->delete_address( $token, $address_id );
		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '刪除地址失敗，請稍後再試。', 'neverland-medusa' ) );
		}

		$this->redirect_with_notice( $redirect_to, 'address_deleted' );
	}

	/**
	 * Lets a logged-in member request that a past guest order (identified by
	 * its order_code + the email used at checkout, not Medusa's internal
	 * order_id, which the member never sees) be transferred to their account.
	 *
	 * Deliberately always redirects with the same 'order_claim_submitted'
	 * notice regardless of whether a matching, still-unclaimed order was
	 * actually found — lookup_order_by_code()'s own non-enumeration
	 * guarantee would be undone if this method displayed a different message
	 * for "not found" vs. "request sent".
	 */
	public function handle_claim_order() {
		$this->verify_request( self::CLAIM_ORDER_ACTION );

		$redirect_to = $this->redirect_target();
		$token       = $this->session->get_token();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '請先登入。', 'neverland-medusa' ) );
		}

		$customer_result = $this->client->get_current_customer( $token );
		$member_email    = $customer_result['customer']['email'] ?? '';

		if ( '' === $member_email || ! $this->consume_rate_limit( 'claim_order_' . $member_email ) ) {
			$this->redirect_with_notice( $redirect_to, 'order_claim_submitted' );
		}

		$order_code  = isset( $_POST['order_code'] ) ? sanitize_text_field( wp_unslash( $_POST['order_code'] ) ) : '';
		$order_email = isset( $_POST['order_email'] ) ? sanitize_email( wp_unslash( $_POST['order_email'] ) ) : '';

		if ( '' !== $order_code && is_email( $order_email ) ) {
			$lookup   = $this->client->lookup_order_by_code( $order_code, $order_email );
			$order_id = $lookup['order_id'] ?? null;

			if ( ! empty( $order_id ) ) {
				$this->client->request_order_transfer( $token, $order_id );
			}
		}

		$this->redirect_with_notice( $redirect_to, 'order_claim_submitted' );
	}

	/**
	 * Renders the "forgot password" email-entry form.
	 */
	public function render_forgot_password(): string {
		$notice      = isset( $_GET['nvmd_member_notice'] ) ? sanitize_key( wp_unslash( $_GET['nvmd_member_notice'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$notice_msg  = isset( $_GET['nvmd_member_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_member_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$redirect_to = $this->current_url();

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/forgot-password.php';
		return (string) ob_get_clean();
	}

	/**
	 * Renders the "set new password" form. Expects `?token=` from the
	 * emailed reset link.
	 */
	public function render_reset_password(): string {
		$notice      = isset( $_GET['nvmd_member_notice'] ) ? sanitize_key( wp_unslash( $_GET['nvmd_member_notice'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$notice_msg  = isset( $_GET['nvmd_member_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_member_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only, the token itself is the one-time credential (15-minute JWT), not a state change.
		$token       = isset( $_GET['token'] ) ? sanitize_text_field( wp_unslash( $_GET['token'] ) ) : '';
		$redirect_to = $this->current_url();

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/reset-password.php';
		return (string) ob_get_clean();
	}

	/**
	 * Confirms an emailed verification code (`?code=`). If the visitor
	 * happens to be logged in already, also writes `email_verified_at` onto
	 * their own Customer metadata so the account page's "not verified"
	 * banner disappears immediately — see class-medusa-client.php's
	 * confirm_email_verification() docblock for why this state lives in
	 * Customer metadata rather than something Medusa exposes directly.
	 */
	public function render_verify_email(): string {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only confirmation, the code itself is the one-time credential.
		$code = isset( $_GET['code'] ) ? sanitize_text_field( wp_unslash( $_GET['code'] ) ) : '';

		if ( '' === $code ) {
			return '<p class="neverland-medusa-error">' . esc_html__( '驗證連結無效。', 'neverland-medusa' ) . '</p>';
		}

		$result = $this->client->confirm_email_verification( $code );

		if ( ! empty( $result['error'] ) ) {
			return '<p class="neverland-medusa-error">' . esc_html__( '驗證連結無效或已過期，請重新登入後在會員中心重新寄送。', 'neverland-medusa' ) . '</p>';
		}

		$token = $this->session->get_token();
		if ( '' !== $token ) {
			$this->client->update_customer(
				$token,
				array( 'metadata' => array( 'email_verified_at' => gmdate( 'c' ) ) )
			);
		}

		return '<p class="neverland-medusa-notice">' . esc_html__( 'Email 驗證成功！', 'neverland-medusa' ) . '</p>';
	}

	/**
	 * A cart transferred to a registered customer must not be reused as a
	 * guest after logout. Start the browser with a fresh anonymous cart.
	 */
	private function clear_cart_cookie() {
		setcookie(
			Neverland_Cart_Controller::COOKIE_NAME,
			'',
			array(
				'expires'  => time() - YEAR_IN_SECONDS,
				'path'     => '/',
				'domain'   => defined( 'COOKIE_DOMAIN' ) ? COOKIE_DOMAIN : '',
				'secure'   => is_ssl(),
				'httponly' => true,
				'samesite' => 'Lax',
			)
		);
		unset( $_COOKIE[ Neverland_Cart_Controller::COOKIE_NAME ] );
	}

	private function transfer_current_cart( string $token ) {
		if ( empty( $_COOKIE[ Neverland_Cart_Controller::COOKIE_NAME ] ) ) {
			return;
		}

		$cart_id = sanitize_text_field( wp_unslash( $_COOKIE[ Neverland_Cart_Controller::COOKIE_NAME ] ) );
		if ( '' !== $cart_id ) {
			$this->client->transfer_cart_to_customer( $cart_id, $token );
		}
	}

	private function verify_request( string $action ) {
		if (
			! isset( $_POST[ self::NONCE_FIELD ] ) ||
			! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST[ self::NONCE_FIELD ] ) ), $action )
		) {
			wp_die( esc_html__( 'Security check failed. Please try again.', 'neverland-medusa' ) );
		}
	}

	private function redirect_target(): string {
		$requested = isset( $_POST['redirect_to'] ) ? esc_url_raw( wp_unslash( $_POST['redirect_to'] ) ) : '';
		return wp_validate_redirect( $requested, home_url( '/member-center/' ) );
	}

	private function current_url(): string {
		$scheme = is_ssl() ? 'https://' : 'http://';
		$host   = isset( $_SERVER['HTTP_HOST'] ) ? sanitize_text_field( wp_unslash( $_SERVER['HTTP_HOST'] ) ) : wp_parse_url( home_url(), PHP_URL_HOST );
		$uri    = isset( $_SERVER['REQUEST_URI'] ) ? wp_unslash( $_SERVER['REQUEST_URI'] ) : '/';
		return esc_url_raw( $scheme . $host . $uri );
	}

	private function rate_limit_key( string $email ): string {
		$ip = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : 'unknown';
		return 'nvmd_member_rate_' . hash( 'sha256', strtolower( $email ) . '|' . $ip );
	}

	private function consume_rate_limit( string $email ): bool {
		$key   = $this->rate_limit_key( $email );
		$count = (int) get_transient( $key );
		if ( $count >= self::RATE_LIMIT_MAX ) {
			return false;
		}
		set_transient( $key, $count + 1, self::RATE_LIMIT_WINDOW );
		return true;
	}

	private function clear_rate_limit( string $email ) {
		delete_transient( $this->rate_limit_key( $email ) );
	}

	private function redirect_with_error( string $url, string $message ) {
		wp_safe_redirect( add_query_arg( array( 'nvmd_member_notice' => 'error', 'nvmd_member_msg' => $message ), $url ) );
		exit;
	}

	private function redirect_with_notice( string $url, string $notice ) {
		wp_safe_redirect( add_query_arg( 'nvmd_member_notice', $notice, $url ) );
		exit;
	}
}
