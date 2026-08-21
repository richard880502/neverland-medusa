<?php
/**
 * Settings → Neverland Medusa admin page.
 *
 * Registers base_url / publishable_key / cache_ttl via the WP Settings API,
 * and provides a nonce-protected "flush cache now" action that deletes all
 * transients created by this plugin.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Settings_Page {

	const OPTION_NAME = 'neverland_medusa_settings';
	const PAGE_SLUG    = 'neverland-medusa';
	const FLUSH_ACTION  = 'neverland_medusa_flush_cache';
	const FLUSH_NONCE   = 'neverland_medusa_flush_cache_nonce';

	public function __construct() {
		add_action( 'admin_menu', array( $this, 'add_settings_page' ) );
		add_action( 'admin_init', array( $this, 'register_settings' ) );
		add_action( 'admin_post_' . self::FLUSH_ACTION, array( $this, 'handle_flush_cache' ) );
	}

	public function add_settings_page() {
		add_options_page(
			__( 'Neverland Medusa', 'neverland-medusa' ),
			__( 'Neverland Medusa', 'neverland-medusa' ),
			'manage_options',
			self::PAGE_SLUG,
			array( $this, 'render_page' )
		);
	}

	public function register_settings() {
		register_setting(
			self::OPTION_NAME,
			self::OPTION_NAME,
			array(
				'type'              => 'array',
				'sanitize_callback' => array( $this, 'sanitize_settings' ),
				'default'           => array(
					'base_url'        => 'http://host.docker.internal:9000',
					'publishable_key' => '',
					'cache_ttl'       => 300,
				),
			)
		);

		add_settings_section(
			'neverland_medusa_main_section',
			__( 'Medusa Connection', 'neverland-medusa' ),
			array( $this, 'render_section_intro' ),
			self::PAGE_SLUG
		);

		add_settings_field(
			'base_url',
			__( 'Medusa Base URL', 'neverland-medusa' ),
			array( $this, 'render_base_url_field' ),
			self::PAGE_SLUG,
			'neverland_medusa_main_section'
		);

		add_settings_field(
			'publishable_key',
			__( 'Publishable API Key', 'neverland-medusa' ),
			array( $this, 'render_publishable_key_field' ),
			self::PAGE_SLUG,
			'neverland_medusa_main_section'
		);

		add_settings_field(
			'cache_ttl',
			__( 'Cache TTL (seconds)', 'neverland-medusa' ),
			array( $this, 'render_cache_ttl_field' ),
			self::PAGE_SLUG,
			'neverland_medusa_main_section'
		);
	}

	/**
	 * @param array $input Raw settings submitted from the form.
	 * @return array Sanitized settings.
	 */
	public function sanitize_settings( $input ) {
		$output = array();

		$output['base_url'] = isset( $input['base_url'] )
			? untrailingslashit( sanitize_text_field( $input['base_url'] ) )
			: 'http://host.docker.internal:9000';

		$output['publishable_key'] = isset( $input['publishable_key'] )
			? sanitize_text_field( $input['publishable_key'] )
			: '';

		$output['cache_ttl'] = isset( $input['cache_ttl'] )
			? max( 0, absint( $input['cache_ttl'] ) )
			: 300;

		return $output;
	}

	public function render_section_intro() {
		echo '<p>' . esc_html__( 'Connection details for the Medusa.js Store API. This is a read-only Phase 1 bridge — no cart, checkout, or payment endpoints are used.', 'neverland-medusa' ) . '</p>';
	}

	public function render_base_url_field() {
		$settings = $this->get_settings();
		printf(
			'<input type="text" class="regular-text" name="%1$s[base_url]" value="%2$s" placeholder="http://host.docker.internal:9000" />',
			esc_attr( self::OPTION_NAME ),
			esc_attr( $settings['base_url'] )
		);
		echo '<p class="description">' . esc_html__( 'Use http://host.docker.internal:9000 when WordPress runs in a Docker container and Medusa runs on the host Mac.', 'neverland-medusa' ) . '</p>';
	}

	public function render_publishable_key_field() {
		$settings = $this->get_settings();
		printf(
			'<input type="text" class="regular-text" name="%1$s[publishable_key]" value="%2$s" />',
			esc_attr( self::OPTION_NAME ),
			esc_attr( $settings['publishable_key'] )
		);
	}

	public function render_cache_ttl_field() {
		$settings = $this->get_settings();
		printf(
			'<input type="number" min="0" step="1" name="%1$s[cache_ttl]" value="%2$s" /> %3$s',
			esc_attr( self::OPTION_NAME ),
			esc_attr( $settings['cache_ttl'] ),
			esc_html__( 'seconds', 'neverland-medusa' )
		);
	}

	private function get_settings() {
		$defaults = array(
			'base_url'        => 'http://host.docker.internal:9000',
			'publishable_key' => '',
			'cache_ttl'       => 300,
		);

		return wp_parse_args( get_option( self::OPTION_NAME, array() ), $defaults );
	}

	public function render_page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Neverland Medusa Bridge', 'neverland-medusa' ); ?></h1>

			<?php if ( isset( $_GET['nvmd_cache_flushed'] ) ) : ?>
				<div class="notice notice-success is-dismissible">
					<p><?php esc_html_e( 'Medusa product cache flushed.', 'neverland-medusa' ); ?></p>
				</div>
			<?php endif; ?>

			<form method="post" action="options.php">
				<?php
				settings_fields( self::OPTION_NAME );
				do_settings_sections( self::PAGE_SLUG );
				submit_button( __( 'Save Settings', 'neverland-medusa' ) );
				?>
			</form>

			<hr />

			<h2><?php esc_html_e( 'Cache', 'neverland-medusa' ); ?></h2>
			<p><?php esc_html_e( 'Product data and the resolved region id are cached in transients. Use this if you changed data in Medusa and want the site to pick it up immediately.', 'neverland-medusa' ); ?></p>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="<?php echo esc_attr( self::FLUSH_ACTION ); ?>" />
				<?php wp_nonce_field( self::FLUSH_ACTION, self::FLUSH_NONCE ); ?>
				<?php submit_button( __( 'Flush cache now', 'neverland-medusa' ), 'secondary', 'submit', false ); ?>
			</form>
		</div>
		<?php
	}

	/**
	 * Handles the "Flush cache now" form submission. State-changing admin
	 * action, so it is nonce-protected and capability-checked.
	 */
	public function handle_flush_cache() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to do this.', 'neverland-medusa' ) );
		}

		if (
			! isset( $_POST[ self::FLUSH_NONCE ] ) ||
			! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST[ self::FLUSH_NONCE ] ) ), self::FLUSH_ACTION )
		) {
			wp_die( esc_html__( 'Security check failed. Please try again.', 'neverland-medusa' ) );
		}

		// Shared with includes/class-cache-flush-endpoint.php's webhook
		// receiver (2026-08-20, I1) — see that method's own docblock for why
		// this is a blunt "flush everything" rather than surgical
		// per-product invalidation.
		Neverland_Medusa_Client::flush_cache();

		wp_safe_redirect(
			add_query_arg(
				'nvmd_cache_flushed',
				'1',
				admin_url( 'options-general.php?page=' . self::PAGE_SLUG )
			)
		);
		exit;
	}
}
