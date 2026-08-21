/**
 * Populates the header mini-cart dropdown with the real Medusa cart.
 *
 * WooCommerce's own cart widget never renders real content server-side —
 * it leaves an empty `<div class="widget_shopping_cart_content"></div>`
 * placeholder for its own `wc-cart-fragments.js` to fill in via AJAX. That
 * script is deliberately dequeued site-wide (see
 * class-oceanwp-cart-icon.php) because it would only ever show
 * WooCommerce's own, permanently-empty bridge-period cart. This is the
 * equivalent mechanism sourced from Medusa instead: fetch the current
 * cart's HTML (already rendered server-side to match WooCommerce's own
 * markup — see class-mini-cart-widget.php) and inject it into every
 * instance of that placeholder on the page (OceanWP renders it twice:
 * desktop header + mobile menu).
 *
 * Runs on every page load, not just cart/checkout — this widget lives in
 * the site header, which appears everywhere. There is no cart-mutating
 * AJAX anywhere in this plugin (every action is a full-page POST +
 * redirect), so a single fetch on load is enough; there is never a case
 * where the cart changes without a full page reload.
 */
( function () {
	"use strict";

	function populate() {
		var targets = document.querySelectorAll( '.widget_shopping_cart_content' );

		if ( ! targets.length || typeof nvmdMiniCart === 'undefined' ) {
			return;
		}

		// cache: 'no-store' as a second layer on top of the endpoint's own
		// nocache_headers() — belt and suspenders against any intermediate
		// cache serving a stale response (this is per-visitor cart data).
		fetch( nvmdMiniCart.endpoint, { credentials: 'same-origin', cache: 'no-store' } )
			.then( function ( response ) {
				return response.json();
			} )
			.then( function ( data ) {
				if ( ! data || typeof data.html !== 'string' ) {
					return;
				}

				targets.forEach( function ( el ) {
					el.innerHTML = data.html;
				} );
			} )
			.catch( function () {
				// 讀取失敗就維持原本的空白占位，不影響頁面其他功能。
			} );
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', populate );
	} else {
		populate();
	}
} )();
