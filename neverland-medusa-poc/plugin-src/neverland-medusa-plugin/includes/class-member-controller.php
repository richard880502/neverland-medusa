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
	const UPDATE_PASSWORD_ACTION    = 'nvmd_member_update_password';
	const SAVE_ADDRESS_ACTION       = 'nvmd_member_save_address';
	const DELETE_ADDRESS_ACTION     = 'nvmd_member_delete_address';
	const CLAIM_ORDER_ACTION        = 'nvmd_member_claim_order';
	const REQUEST_CANCELLATION_ACTION = 'nvmd_member_request_cancellation';
	const CONFIRM_EMAIL_ACTION      = 'nvmd_member_confirm_email';
	const CLAIM_COUPON_ACTION       = 'nvmd_member_claim_coupon';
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
		add_action( 'admin_post_nopriv_' . self::CONFIRM_EMAIL_ACTION, array( $this, 'handle_confirm_email' ) );
		add_action( 'admin_post_' . self::CONFIRM_EMAIL_ACTION, array( $this, 'handle_confirm_email' ) );

		// 以下四個動作都要求已登入——同時掛 priv/nopriv 兩個 hook，未登入的
		// 訪客一樣會被導向 handler，由 handler 自己檢查 session 是否存在並
		// 導回錯誤訊息，而不是讓 WordPress 對未登入使用者回一個原生 403，
		// 這樣才能沿用既有的 redirect_with_error() 提示風格。
		add_action( 'admin_post_' . self::RESEND_VERIFICATION_ACTION, array( $this, 'handle_resend_verification' ) );
		add_action( 'admin_post_nopriv_' . self::RESEND_VERIFICATION_ACTION, array( $this, 'handle_resend_verification' ) );
		add_action( 'admin_post_' . self::UPDATE_PROFILE_ACTION, array( $this, 'handle_update_profile' ) );
		add_action( 'admin_post_nopriv_' . self::UPDATE_PROFILE_ACTION, array( $this, 'handle_update_profile' ) );
		add_action( 'admin_post_' . self::UPDATE_PASSWORD_ACTION, array( $this, 'handle_update_password' ) );
		add_action( 'admin_post_nopriv_' . self::UPDATE_PASSWORD_ACTION, array( $this, 'handle_update_password' ) );
		add_action( 'admin_post_' . self::SAVE_ADDRESS_ACTION, array( $this, 'handle_save_address' ) );
		add_action( 'admin_post_nopriv_' . self::SAVE_ADDRESS_ACTION, array( $this, 'handle_save_address' ) );
		add_action( 'admin_post_' . self::DELETE_ADDRESS_ACTION, array( $this, 'handle_delete_address' ) );
		add_action( 'admin_post_nopriv_' . self::DELETE_ADDRESS_ACTION, array( $this, 'handle_delete_address' ) );
		add_action( 'admin_post_' . self::CLAIM_ORDER_ACTION, array( $this, 'handle_claim_order' ) );
		add_action( 'admin_post_nopriv_' . self::CLAIM_ORDER_ACTION, array( $this, 'handle_claim_order' ) );
		add_action( 'admin_post_' . self::REQUEST_CANCELLATION_ACTION, array( $this, 'handle_request_cancellation' ) );
		add_action( 'admin_post_nopriv_' . self::REQUEST_CANCELLATION_ACTION, array( $this, 'handle_request_cancellation' ) );
		add_action( 'admin_post_' . self::CLAIM_COUPON_ACTION, array( $this, 'handle_claim_coupon' ) );
		add_action( 'admin_post_nopriv_' . self::CLAIM_COUPON_ACTION, array( $this, 'handle_claim_coupon' ) );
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

	/**
	 * 讓已登入會員在「我的帳號」頁直接更改密碼，不用走忘記密碼寄信流程。
	 *
	 * 真正的身分確認（重新驗證「目前密碼」對不對）在後端 Medusa 那邊做
	 * （見 apps/backend 的 workflows/steps/change-customer-password.ts）——
	 * 這裡只負責基本的表單驗證（欄位不能空、新密碼長度、兩次輸入一致），
	 * 不重複判斷密碼是否正確，避免兩邊邏輯不同步。
	 */
	public function handle_update_password() {
		$this->verify_request( self::UPDATE_PASSWORD_ACTION );

		$redirect_to = $this->redirect_target();
		$token       = $this->session->get_token();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '請先登入。', 'neverland-medusa' ) );
		}

		$current_password = isset( $_POST['current_password'] ) ? (string) wp_unslash( $_POST['current_password'] ) : '';
		$new_password      = isset( $_POST['new_password'] ) ? (string) wp_unslash( $_POST['new_password'] ) : '';
		$confirm           = isset( $_POST['new_password_confirm'] ) ? (string) wp_unslash( $_POST['new_password_confirm'] ) : '';

		if ( '' === $current_password ) {
			$this->redirect_with_error( $redirect_to, __( '請輸入目前的密碼。', 'neverland-medusa' ) );
		}

		if ( strlen( $new_password ) < 8 ) {
			$this->redirect_with_error( $redirect_to, __( '新密碼至少需要 8 個字元。', 'neverland-medusa' ) );
		}

		if ( $new_password !== $confirm ) {
			$this->redirect_with_error( $redirect_to, __( '兩次輸入的新密碼不一致。', 'neverland-medusa' ) );
		}

		$result = $this->client->change_password( $token, $current_password, $new_password );

		if ( ! empty( $result['error'] ) ) {
			if ( 401 === (int) ( $result['code'] ?? 0 ) ) {
				$this->session->destroy();
				$this->redirect_with_error( $redirect_to, __( '登入已逾時，請重新登入。', 'neverland-medusa' ) );
			}
			$this->redirect_with_error( $redirect_to, $result['message'] ?? __( '更改密碼失敗，請稍後再試。', 'neverland-medusa' ) );
		}

		$this->redirect_with_notice( $redirect_to, 'password_changed' );
	}

	/**
	 * 會員在「優惠券」頁自己輸入代碼領取——不管有效/無效/已領過，Medusa
	 * 回傳的錯誤訊息可以直接原樣顯示給客人看（不是像訂單查詢那種故意
	 * 不區分錯誤原因的情境，領取優惠券本來就該讓客人知道代碼對不對）。
	 */
	public function handle_claim_coupon() {
		$this->verify_request( self::CLAIM_COUPON_ACTION );

		$redirect_to = $this->redirect_target();
		$token       = $this->session->get_token();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '請先登入。', 'neverland-medusa' ) );
		}

		$code = isset( $_POST['coupon_code'] ) ? sanitize_text_field( wp_unslash( $_POST['coupon_code'] ) ) : '';

		if ( '' === $code ) {
			$this->redirect_with_error( $redirect_to, __( '請輸入優惠碼。', 'neverland-medusa' ) );
		}

		$result = $this->client->claim_coupon( $token, $code );

		if ( ! empty( $result['error'] ) ) {
			if ( 401 === (int) ( $result['code'] ?? 0 ) ) {
				$this->session->destroy();
				$this->redirect_with_error( $redirect_to, __( '登入已逾時，請重新登入。', 'neverland-medusa' ) );
			}
			$this->redirect_with_error( $redirect_to, $result['message'] ?? __( '領取失敗，請確認優惠碼是否正確。', 'neverland-medusa' ) );
		}

		$this->redirect_with_notice( $redirect_to, 'coupon_claimed' );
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
	 *
	 * 2026-09-12：新增「信箱必須已驗證」的檢查。歸戶動作是憑「輸入的
	 * email + order_code」去認領一筆訪客訂單，等於是把 email 本人身分
	 * 當成憑證使用；如果帳號的 email 還沒驗證過，代表還沒證明這個信箱
	 * 真的是本人的，此時仍放行歸戶就可能被拿別人的信箱去認領對方的訂單
	 * （這個信箱底下可能有無關的人下的訪客訂單）。跟 handle_register()
	 * 那個「不擋登入」的既有決定不衝突——那個決定放行的是一般的帳號使用
	 * （瀏覽、結帳),這裡單獨擋的是「用 email 認領別人訂單」這個對信箱
	 * 真偽比較敏感的動作。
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

		if ( empty( $customer_result['customer']['metadata']['email_verified_at'] ) ) {
			$this->redirect_with_error( $redirect_to, __( '請先完成 Email 驗證後再認領訂單。', 'neverland-medusa' ) );
		}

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
	 * Lets a logged-in member ask that one of their own orders be cancelled.
	 *
	 * Unlike handle_claim_order(), there is no non-enumeration concern here
	 * — the member is authenticated and this only ever touches their own
	 * orders — so real error messages from the backend (already-cancelled,
	 * not-your-order) are shown as-is instead of a single generic notice.
	 *
	 * This never cancels the order itself. It only records the request and
	 * notifies admins; the actual cancellation (and, for credit-card orders,
	 * the automatic ECPay refund) only happens once an admin reviews the
	 * request in Medusa and performs the native "Cancel order" action there
	 * (see the backend's request-order-cancellation.ts for the full reasoning).
	 */
	public function handle_request_cancellation() {
		$this->verify_request( self::REQUEST_CANCELLATION_ACTION );

		$redirect_to = $this->redirect_target();
		$token       = $this->session->get_token();

		if ( '' === $token ) {
			$this->redirect_with_error( $redirect_to, __( '請先登入。', 'neverland-medusa' ) );
		}

		$customer_result = $this->client->get_current_customer( $token );
		$member_email    = $customer_result['customer']['email'] ?? '';

		if ( '' === $member_email || ! $this->consume_rate_limit( 'request_cancellation_' . $member_email ) ) {
			$this->redirect_with_error( $redirect_to, __( '請求次數過多，請稍後再試。', 'neverland-medusa' ) );
		}

		$order_id = isset( $_POST['order_id'] ) ? sanitize_text_field( wp_unslash( $_POST['order_id'] ) ) : '';
		$reason   = isset( $_POST['reason'] ) ? sanitize_textarea_field( wp_unslash( $_POST['reason'] ) ) : '';

		if ( '' === $order_id ) {
			$this->redirect_with_error( $redirect_to, __( '缺少訂單編號。', 'neverland-medusa' ) );
		}

		$result = $this->client->request_order_cancellation( $token, $order_id, $reason );

		if ( ! empty( $result['error'] ) ) {
			if ( 401 === (int) ( $result['code'] ?? 0 ) ) {
				$this->session->destroy();
				$this->redirect_with_error( $redirect_to, __( '登入已逾時，請重新登入。', 'neverland-medusa' ) );
			}
			$this->redirect_with_error( $redirect_to, $result['message'] ?? __( '送出取消請求失敗，請稍後再試。', 'neverland-medusa' ) );
		}

		$this->redirect_with_notice( $redirect_to, 'cancellation_requested' );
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
	 * Shows the verify-email landing page. Deliberately does **not** confirm
	 * the code on this GET page load — see handle_confirm_email() for why.
	 * The actual confirmation only happens when the visitor clicks the
	 * button, which POSTs to admin-post.php.
	 *
	 * 2026-09-10：這裡曾經在頁面一載入（GET）就立刻呼叫
	 * confirm_email_verification()，實測抓到一個真實帳號
	 * （afreedom1345@gmail.com）在請求驗證信後幾十秒內、連續兩次都回報
	 * 「驗證碼無效」——時間差遠不足以是 15 分鐘的過期時間，比對綠界那邊
	 * 「GET 不該有副作用」的教訓，判斷是信箱軟體或安全掃描程式在使用者
	 * 真的點擊之前，背景先預先訪問過這個連結一次，把一次性驗證碼在使用者
	 * 真人點擊前就先用掉了——這是一次性連結常見的通病（跟密碼重設信容易
	 * 中招是同一類問題）。修法是標準做法：GET 只顯示頁面、不觸發任何有
	 * 副作用的動作，真正的確認動作改成需要使用者主動點擊按鈕觸發的 POST，
	 * 被動的預先訪問就不會再消耗掉驗證碼。
	 */
	public function render_verify_email(): string {
		wp_enqueue_style( 'neverland-medusa-widget' );

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only display; the state-changing confirmation happens in handle_confirm_email() via POST.
		$notice     = isset( $_GET['nvmd_member_notice'] ) ? sanitize_key( wp_unslash( $_GET['nvmd_member_notice'] ) ) : '';
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$notice_msg = isset( $_GET['nvmd_member_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_member_msg'] ) ) : '';

		if ( 'verified' === $notice ) {
			return '<div class="nvmd-verify-email"><p class="neverland-medusa-notice">' . esc_html__( 'Email 驗證成功！', 'neverland-medusa' ) . '</p></div>';
		}

		if ( 'error' === $notice && '' !== $notice_msg ) {
			return '<div class="nvmd-verify-email"><p class="neverland-medusa-error">' . esc_html( $notice_msg ) . '</p></div>';
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only display; the code itself is only ever consumed in handle_confirm_email() via POST.
		$code = isset( $_GET['code'] ) ? sanitize_text_field( wp_unslash( $_GET['code'] ) ) : '';

		if ( '' === $code ) {
			return '<div class="nvmd-verify-email"><p class="neverland-medusa-error">' . esc_html__( '驗證連結無效。', 'neverland-medusa' ) . '</p></div>';
		}

		ob_start();
		?>
		<div class="nvmd-verify-email">
			<p><?php esc_html_e( '請按下方按鈕完成 Email 驗證。', 'neverland-medusa' ); ?></p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="<?php echo esc_attr( self::CONFIRM_EMAIL_ACTION ); ?>" />
				<input type="hidden" name="code" value="<?php echo esc_attr( $code ); ?>" />
				<input type="hidden" name="redirect_to" value="<?php echo esc_url( $this->current_url() ); ?>" />
				<button type="submit" class="woocommerce-button button"><?php esc_html_e( '確認驗證我的 Email', 'neverland-medusa' ); ?></button>
			</form>
		</div>
		<?php
		return (string) ob_get_clean();
	}

	/**
	 * The actual, side-effecting confirmation — only reachable via the
	 * button POST on render_verify_email()'s landing page, never on plain
	 * GET page load. See that method's docblock for why this split exists.
	 *
	 * `redirect_to` here is always the verify-email page itself (set by
	 * render_verify_email() when it renders the button), not an
	 * open-ended arbitrary target — same wp_validate_redirect() guard
	 * redirect_target() already uses elsewhere in this class.
	 *
	 * No nonce: the emailed `code` itself is already the one-time
	 * credential proving intent, same reasoning as
	 * class-order-transfer-shortcode.php's guest accept flow.
	 */
	public function handle_confirm_email() {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- the emailed code itself is the one-time credential, see docblock above.
		$code = isset( $_POST['code'] ) ? sanitize_text_field( wp_unslash( $_POST['code'] ) ) : '';
		// phpcs:ignore WordPress.Security.NonceVerification.Missing
		$redirect_to = isset( $_POST['redirect_to'] ) ? esc_url_raw( wp_unslash( $_POST['redirect_to'] ) ) : '';
		$redirect_to = wp_validate_redirect( $redirect_to, home_url( '/verify-email/' ) );

		if ( '' === $code ) {
			$this->redirect_with_error( $redirect_to, __( '驗證連結無效。', 'neverland-medusa' ) );
		}

		$result = $this->client->confirm_email_verification( $code );

		if ( ! empty( $result['error'] ) ) {
			$this->redirect_with_error(
				$redirect_to,
				__( '驗證連結無效或已過期，請重新登入後在會員中心重新寄送。', 'neverland-medusa' )
			);
		}

		// 2026-09-09：`email_verified_at` 現在由後端的
		// /store/customers/confirm-email-verification 直接寫入（見
		// class-medusa-client.php::confirm_email_verification() 的說明），
		// 不再需要這裡另外判斷「有沒有登入 session」才補寫——那個舊寫法
		// 只要訪客換一台裝置/瀏覽器點驗證信連結就會靜靜失效。

		$this->redirect_with_notice( $redirect_to, 'verified' );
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
