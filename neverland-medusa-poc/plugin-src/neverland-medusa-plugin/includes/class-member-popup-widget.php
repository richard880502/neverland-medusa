<?php
/**
 * Elementor "Member Popup" widget.
 *
 * Login/register ONLY — full account management (order history, address
 * book, profile edit) stays on the existing /my-account/ page
 * ([medusa_member_account], see templates/member-account.php); this popup
 * just gives a logged-out visitor a faster way to sign in from anywhere on
 * the site without leaving the page they're on.
 *
 * Posts to the same Neverland_Medusa_Member_Controller admin-post.php
 * actions the full account page uses. That controller's own
 * redirect_target()/wp_validate_redirect() already accepts any on-site URL
 * (see class-member-controller.php), so this widget can safely send
 * visitors back to whatever page they triggered the popup from instead of
 * forcing a jump to /my-account/.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Member_Popup_Widget extends \Elementor\Widget_Base {

	public function get_name() {
		return 'neverland_member_popup';
	}

	public function get_title() {
		return __( 'Member Popup', 'neverland-medusa' );
	}

	public function get_icon() {
		return 'eicon-lock-user';
	}

	public function get_categories() {
		return array( 'general' );
	}

	public function get_keywords() {
		return array( 'medusa', 'member', 'login', 'popup', 'neverland' );
	}

	protected function register_controls() {}

	protected function render() {
		wp_enqueue_style( 'neverland-medusa-widget' );
		wp_enqueue_style(
			'neverland-medusa-panel-drawer',
			NEVERLAND_MEDUSA_URL . 'assets/css/panel-drawer.css',
			array(),
			(string) filemtime( NEVERLAND_MEDUSA_PATH . 'assets/css/panel-drawer.css' )
		);

		wp_enqueue_script(
			'neverland-medusa-panel-toggle',
			NEVERLAND_MEDUSA_URL . 'assets/js/panel-toggle.js',
			array(),
			(string) filemtime( NEVERLAND_MEDUSA_PATH . 'assets/js/panel-toggle.js' ),
			true
		);

		$session      = new Neverland_Medusa_Member_Session();
		$is_logged_in = (bool) $session->get_token();
		$account_url  = $this->get_account_url();

		// Only needed for the logged-out branch — login-popup.php reads
		// these, see member-popup-panel.php.
		$redirect_to = '';
		$notice      = '';
		$notice_msg  = '';

		if ( ! $is_logged_in ) {
			$redirect_to = $this->current_url();
			$notice      = isset( $_GET['nvmd_member_notice'] ) ? sanitize_key( wp_unslash( $_GET['nvmd_member_notice'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$notice_msg  = isset( $_GET['nvmd_member_msg'] ) ? sanitize_text_field( wp_unslash( $_GET['nvmd_member_msg'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		}

		include NEVERLAND_MEDUSA_PATH . 'templates/partials/member-popup-panel.php';
	}

	/**
	 * Same settings-driven URL pattern already used by
	 * Neverland_OceanWP_Cart_Icon::get_cart_page_url() /
	 * Neverland_Mini_Cart_Widget::get_page_url() — falls back to
	 * /my-account/, the slug the site's [medusa_member_account] page
	 * actually uses.
	 */
	private function get_account_url(): string {
		$settings = get_option( 'neverland_medusa_settings', array() );
		return ! empty( $settings['account_url'] ) ? $settings['account_url'] : home_url( '/my-account/' );
	}

	/**
	 * Same "scheme + host + request URI" pattern as
	 * Neverland_Medusa_Member_Controller::current_url() (private there, so
	 * duplicated here) — lets a successful popup login redirect back to
	 * whatever page the visitor actually triggered it from.
	 */
	private function current_url(): string {
		$scheme = is_ssl() ? 'https://' : 'http://';
		$host   = isset( $_SERVER['HTTP_HOST'] ) ? sanitize_text_field( wp_unslash( $_SERVER['HTTP_HOST'] ) ) : wp_parse_url( home_url(), PHP_URL_HOST );
		$uri    = isset( $_SERVER['REQUEST_URI'] ) ? wp_unslash( $_SERVER['REQUEST_URI'] ) : '/';
		return esc_url_raw( $scheme . $host . $uri );
	}
}
