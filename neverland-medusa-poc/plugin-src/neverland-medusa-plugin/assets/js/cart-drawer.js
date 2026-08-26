/**
 * Cart drawer trigger — click to open the slide panel (via
 * NeverlandPanelToggle, see panel-toggle.js) and fetch the current Medusa
 * cart into it. Same nvmd_mini_cart endpoint and mini-cart-content.php
 * markup the header's hover dropdown already uses (see
 * class-mini-cart-widget.php / mini-cart.js) — this only changes the
 * trigger (click instead of hover) and the container (full-height panel
 * instead of a small dropdown), not how the cart data itself is fetched or
 * rendered.
 */
( function () {
	"use strict";

	function fetchAndFill() {
		var body = document.querySelector( '#nvmd-cart-drawer .nvmd-cart-drawer__body' );
		if ( ! body || typeof nvmdCartDrawer === 'undefined' ) {
			return;
		}

		body.innerHTML = '<p class="nvmd-panel__loading">' + '載入中…' + '</p>';

		// cache: 'no-store' as a second layer on top of the endpoint's own
		// nocache_headers() — this is per-visitor cart data.
		fetch( nvmdCartDrawer.endpoint, { credentials: 'same-origin', cache: 'no-store' } )
			.then( function ( response ) {
				return response.json();
			} )
			.then( function ( data ) {
				if ( data && typeof data.html === 'string' ) {
					body.innerHTML = data.html;
				}
			} )
			.catch( function () {
				body.innerHTML = '<p class="neverland-medusa-error">無法載入購物車，請稍後再試。</p>';
			} );
	}

	document.addEventListener( 'click', function ( event ) {
		if ( ! event.target.closest( '.nvmd-cart-drawer-trigger__button' ) ) {
			return;
		}

		event.preventDefault();

		// 先開面板（含載入中提示），再等資料回來——比等 fetch 完成才打開，
		// 側滑動畫的回饋感更即時。
		if ( window.NeverlandPanelToggle ) {
			window.NeverlandPanelToggle.open( 'nvmd-cart-drawer' );
		}

		fetchAndFill();
	} );
} )();
