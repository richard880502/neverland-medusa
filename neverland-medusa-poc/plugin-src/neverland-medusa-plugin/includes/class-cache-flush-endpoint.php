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
 *
 * 2026-09-16: also purges the site's whole-page HTML cache here (not just
 * the transients above). Found while investigating why the "已售完"
 * (sold out) badge on the product grid can lag real Medusa inventory by
 * hours: the transient layer above already gets flushed near-instantly by
 * this same webhook, but the full-page cache is a completely separate
 * layer — it caches the fully-rendered HTML of the homepage/shop/product
 * pages for guests, and nothing was purging it when inventory changed, so
 * a guest could keep seeing a stale "in stock" page long after the
 * transient (and therefore a fresh page load) would show 已售完.
 *
 * Checked this environment directly rather than assuming from docs: WP
 * Rocket is NOT actually installed/active here (docs/FRAGILE_DEPENDENCIES.md
 * describes it, but `active_plugins` and the absence of any
 * wp-content/cache/wp-rocket directory say otherwise) — the plugin that's
 * actually generating a full-page HTML cache on this site is **Jetpack
 * Boost's Page Cache module** (`wp-content/boost-cache/`). Firing both
 * `rocket_clean_domain()` (guarded by function_exists()) and Jetpack
 * Boost's `jetpack_boost_clear_page_cache_all` action, since both are
 * no-ops when their respective plugin/module isn't present — this stays
 * correct if the active cache plugin ever changes, instead of hard-coding
 * an assumption about which one is running.
 *
 * Purging the whole domain/cache rather than just the affected product's
 * URL, since a sold-out product can appear on the homepage/shop
 * archive/category pages too, not just its own product page, and
 * inventory changes are infrequent enough that a full purge is cheap.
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

		// function_exists() 保護：WP Rocket 沒安裝/沒啟用的環境（例如本機
		// 開發)呼叫這支端點還是要正常運作，不能因為函式不存在就整個報錯。
		if ( function_exists( 'rocket_clean_domain' ) ) {
			rocket_clean_domain();
		}

		// 這個站台實際在用的整頁快取是 Jetpack Boost 的 Page Cache
		// 模組，不是 WP Rocket（已直接查證：active_plugins 裡沒有
		// wp-rocket，實際生成快取檔案的是 wp-content/boost-cache/)。
		// `do_action()` 對沒有任何監聽者的 hook 本來就是安全的無動作，
		// 不需要額外的 function_exists() 保護。
		do_action( 'jetpack_boost_clear_page_cache_all' );

		return new WP_REST_Response( array( 'flushed' => true ), 200 );
	}
}
