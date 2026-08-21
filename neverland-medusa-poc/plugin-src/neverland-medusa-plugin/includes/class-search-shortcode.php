<?php
/**
 * Medusa product search (Phase 4, Task O).
 *
 * Replaces WordPress's default post search with a Medusa product search,
 * since products aren't WordPress posts anymore.
 *
 * First attempt was a dedicated `/search-results/` page with a
 * `[medusa_search_results]` shortcode reading `?s=`. That broke: WordPress
 * treats `?s=` as a real search query regardless of which page's rewrite
 * rule the path otherwise matches, and a specific page slug + `?s=`
 * together 404s (verified — `/search-results/` alone is a normal 200, add
 * `?s=Jersey` and it's a 404). The correct approach is to intercept
 * WordPress's own native search results flow (`/?s=keyword`, `is_search()`)
 * on `template_redirect`, rather than fight it with a custom page. The
 * shortcode is kept too, in case a page ever wants to embed search results
 * directly, but the real integration point is the native search.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Search_Shortcode {

	public function __construct() {
		add_shortcode( 'medusa_search_results', array( $this, 'render' ) );
		add_action( 'template_redirect', array( $this, 'intercept_native_search' ) );
	}

	/**
	 * Take over WordPress's own search results page (`/?s=...`) entirely —
	 * the default theme search template would otherwise loop over
	 * `have_posts()` and find nothing, since products live in Medusa, not
	 * as WordPress posts.
	 */
	public function intercept_native_search(): void {
		if ( ! is_search() || is_admin() ) {
			return;
		}

		get_header();
		echo $this->render(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- render() already escapes everything via templates/search-results.php.
		get_footer();
		exit;
	}

	public function render(): string {
		$keyword = isset( $_GET['s'] ) ? sanitize_text_field( wp_unslash( $_GET['s'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only search query, not a state change.

		neverland_medusa_enqueue_oceanwp_styles();

		$client = new Neverland_Medusa_Client();

		$result = '' !== $keyword
			? $client->get_products( array( 'q' => $keyword, 'limit' => 48 ) )
			: array( 'products' => array() );

		ob_start();
		include NEVERLAND_MEDUSA_PATH . 'templates/search-results.php';
		return (string) ob_get_clean();
	}
}
