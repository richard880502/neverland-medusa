/**
 * Quick View trigger + modal open/close.
 *
 * Reimplements OceanWP's own woo-quick-view.min.js interaction (same
 * #owp-qv-wrap modal, same .owp-qv-open/.is-visible classes so the theme's
 * own woo-quick-view.min.css drives the backdrop/centering/fade-in for
 * free) — but posts a Medusa product *handle* instead of a WooCommerce
 * numeric post ID, and has no jQuery/babel-runtime dependency.
 */
( function () {
	'use strict';

	function getConfig() {
		return window.nvmdQuickView || null;
	}

	function openModal( html ) {
		var wrap = document.getElementById( 'owp-qv-wrap' );
		var content = document.getElementById( 'owp-qv-content' );

		if ( ! wrap || ! content ) {
			return;
		}

		content.innerHTML = html;

		// The injected markup includes a fresh `.neverland-medusa-single-product`
		// wrapper, but single-product.js already ran its one-time
		// DOMContentLoaded init before this content existed — wire this
		// instance up directly instead (see the note on
		// window.NeverlandMedusaSingleProduct in single-product.js).
		if ( window.NeverlandMedusaSingleProduct ) {
			var productWrapper = content.querySelector( '.neverland-medusa-single-product' );
			if ( productWrapper ) {
				window.NeverlandMedusaSingleProduct.initSingleProductWidget( productWrapper );
			}
		}

		document.body.classList.add( 'owp-qv-open' );
		wrap.style.display = 'block';

		// Matches OceanWP's own fade-in timing: flip display first, add the
		// transition-triggering class on the next frame so the CSS
		// transition (opacity/transform on .owp-qv-content-wrap) actually
		// runs instead of jumping straight to the end state.
		window.requestAnimationFrame( function () {
			wrap.classList.add( 'is-visible' );
		} );
	}

	function closeModal() {
		var wrap = document.getElementById( 'owp-qv-wrap' );

		if ( ! wrap ) {
			return;
		}

		wrap.classList.remove( 'is-visible' );
		document.body.classList.remove( 'owp-qv-open' );

		window.setTimeout( function () {
			wrap.style.display = 'none';
			var content = document.getElementById( 'owp-qv-content' );
			if ( content ) {
				content.innerHTML = '';
			}
		}, 300 );
	}

	function showError( message ) {
		var content = document.getElementById( 'owp-qv-content' );
		if ( content ) {
			content.innerHTML = '<p class="neverland-medusa-error">' + message + '</p>';
		}
		document.body.classList.add( 'owp-qv-open' );
		var wrap = document.getElementById( 'owp-qv-wrap' );
		if ( wrap ) {
			wrap.style.display = 'block';
			window.requestAnimationFrame( function () {
				wrap.classList.add( 'is-visible' );
			} );
		}
	}

	function requestQuickView( handle ) {
		var config = getConfig();
		if ( ! config ) {
			return;
		}

		var body = new window.URLSearchParams();
		body.set( 'action', 'nvmd_quick_view' );
		body.set( 'nonce', config.nonce );
		body.set( 'product_handle', handle );

		window
			.fetch( config.ajaxUrl, {
				method: 'POST',
				credentials: 'same-origin',
				headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body: body.toString(),
			} )
			.then( function ( response ) {
				return response.json();
			} )
			.then( function ( json ) {
				if ( json && json.success && json.data && json.data.output ) {
					openModal( json.data.output );
				} else {
					showError( '無法載入商品，請稍後再試。' );
				}
			} )
			.catch( function () {
				showError( '無法載入商品，請稍後再試。' );
			} );
	}

	document.addEventListener( 'click', function ( event ) {
		var trigger = event.target.closest( '.owp-quick-view' );
		if ( trigger ) {
			event.preventDefault();
			var handle = trigger.getAttribute( 'data-nvmd-quick-view' );
			if ( handle ) {
				requestQuickView( handle );
			}
			return;
		}

		if ( event.target.closest( '.owp-qv-close' ) || event.target.closest( '.owp-qv-overlay' ) ) {
			event.preventDefault();
			closeModal();
		}
	} );

	document.addEventListener( 'keydown', function ( event ) {
		if ( 'Escape' === event.key ) {
			closeModal();
		}
	} );
} )();
