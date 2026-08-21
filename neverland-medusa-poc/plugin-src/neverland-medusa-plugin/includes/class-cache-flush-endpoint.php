<?php
/**
 * Webhook receiver for cache invalidation (2026-08-20, I1).
 *
 * Problem this solves: this plugin caches Medusa Store API responses in
 * transients (`Neverland_Medusa_Client::CACHE_PREFIX`, 5-minute default TTL,
 * see class-medusa-client.php) so a busy storefront doesn't hit Medusa on
 * every page view. Until now the only way to clear it early was the manual
 * "flush cache now" button on the settings page — an admin changing a price
 * or publishing a product in Medusa had no way to make that show up on the
 * storefront faster than the TTL. This registers a REST route Medusa's own
 * new `src/subscribers/flush-wordpress-cache.ts` calls on the relevant
 * product/category/inventory events, so the flush happens automatically
 * within moments of the actual change.
 *
 * Auth is a shared secret (`NEVERLAND_CACHE_FLUSH_SECRET`, same value set as
 * an environment variable on the WordPress container and both Medusa
 * services) sent as a header, checked with `hash_equals()` to avoid timing
 * attacks — deliberately not a full HMAC-signed-payload scheme: the only
 * thing this endpoint does is delete some transients, so the blast radius of
 * a leaked secret is "someone can make the cache empty a bit more often,"
 * not a data-modifying or auth-bypassing action. A shared static secret is
 * proportionate to that risk, matching this plugin's existing "settings >
 * env var" pattern elsewhere (e.g. MEDUSA_BASE_URL).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Cache_Flush_Endpoint {

	const ROUTE_NAMESPACE = 'neverland-medusa/v1';
	const ROUTE           = '/flush-cache';
	const SECRET_HEADER    = 'X-Neverland-Cache-Secret';

	public function __construct() {
		add_action( 'rest_api_init', array( $this, 'register_route' ) );
	}

	public function register_route() {
		register_rest_route(
			self::ROUTE_NAMESPACE,
			self::ROUTE,
			array(
				'methods'             => 'POST',
				'callback'            => array( $this, 'handle_request' ),
				'permission_callback' => array( $this, 'authorize_request' ),
			)
		);
	}

	/**
	 * REST permission callbacks are the correct place for auth checks (run
	 * before the callback, and a rejection here produces a proper 401/403
	 * response) — not a manual check inside handle_request().
	 *
	 * @param WP_REST_Request $request
	 * @return bool
	 */
	public function authorize_request( $request ) {
		$configured_secret = getenv( 'NEVERLAND_CACHE_FLUSH_SECRET' );

		if ( ! $configured_secret ) {
			// No secret configured means this feature isn't set up yet on
			// this environment — fail closed, not open.
			return false;
		}

		$provided_secret = $request->get_header( self::SECRET_HEADER );

		if ( ! is_string( $provided_secret ) || '' === $provided_secret ) {
			return false;
		}

		return hash_equals( $configured_secret, $provided_secret );
	}

	/**
	 * @return WP_REST_Response
	 */
	public function handle_request() {
		Neverland_Medusa_Client::flush_cache();

		return new WP_REST_Response( array( 'flushed' => true ), 200 );
	}
}
