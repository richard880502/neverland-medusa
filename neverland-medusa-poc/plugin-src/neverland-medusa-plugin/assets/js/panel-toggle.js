/**
 * Generic open/close chrome shared by the cart drawer and member popup
 * panels — mutual exclusivity (opening one closes the other), overlay
 * click / close button / Esc to dismiss, and a small tab toggle for the
 * member popup's login/register switch.
 *
 * Mirrors the display + is-visible + requestAnimationFrame + setTimeout
 * pattern already used by quick-view.js's #owp-qv-wrap modal, so both
 * interactions feel the same across the site.
 */
( function () {
	"use strict";

	var TRANSITION_MS = 300;
	var previousFocus;

	function getPanel( id ) {
		return document.getElementById( id );
	}

	function openPanel( id ) {
		var panel = getPanel( id );
		if ( ! panel ) {
			return;
		}

		// 一次只開一個面板——先關掉其他還開著的。
		document.querySelectorAll( '.nvmd-panel.is-open' ).forEach( function ( other ) {
			if ( other !== panel ) {
				closePanel( other.id );
			}
		} );

		// Escape the header's stacking context so banners cannot cover the dialog.
		previousFocus = document.activeElement;
		document.body.appendChild( panel );
		panel.setAttribute( 'role', 'dialog' );
		panel.setAttribute( 'aria-modal', 'true' );
		panel.setAttribute( 'aria-label', panel.querySelector( '.nvmd-panel__title' ).textContent );
		document.body.classList.add( 'nvmd-panel-open' );
		panel.style.display = 'block';
		panel.setAttribute( 'aria-hidden', 'false' );

		window.requestAnimationFrame( function () {
			panel.classList.add( 'is-open' );
			panel.querySelector( '.nvmd-panel__close' ).focus();
		} );
	}

	function closePanel( id ) {
		var panel = getPanel( id );
		if ( ! panel || ! panel.classList.contains( 'is-open' ) ) {
			return;
		}

		panel.classList.remove( 'is-open' );
		if ( panel.contains( document.activeElement ) && previousFocus ) previousFocus.focus();
		panel.setAttribute( 'aria-hidden', 'true' );
		document.body.classList.remove( 'nvmd-panel-open' );

		window.setTimeout( function () {
			if ( ! panel.classList.contains( 'is-open' ) ) panel.style.display = 'none';
		}, TRANSITION_MS );
	}

	function closeAllPanels() {
		document.querySelectorAll( '.nvmd-panel.is-open' ).forEach( function ( panel ) {
			closePanel( panel.id );
		} );
	}

	function switchTab( panel, tabKey ) {
		panel.querySelectorAll( '[data-nvmd-tab]' ).forEach( function ( btn ) {
			btn.classList.toggle( 'is-active', btn.getAttribute( 'data-nvmd-tab' ) === tabKey );
		} );
		panel.querySelectorAll( '[data-nvmd-tab-panel]' ).forEach( function ( pane ) {
			pane.hidden = pane.getAttribute( 'data-nvmd-tab-panel' ) !== tabKey;
		} );
	}

	document.addEventListener( 'click', function ( event ) {
		var opener = event.target.closest( '[data-nvmd-panel-open]' );
		if ( opener ) {
			event.preventDefault();
			openPanel( opener.getAttribute( 'data-nvmd-panel-open' ) );
			return;
		}

		var closer = event.target.closest( '.nvmd-panel__close, .nvmd-panel__overlay' );
		if ( closer ) {
			event.preventDefault();
			var panel = closer.closest( '.nvmd-panel' );
			if ( panel ) {
				closePanel( panel.id );
			}
			return;
		}

		var tabBtn = event.target.closest( '[data-nvmd-tab]' );
		if ( tabBtn ) {
			event.preventDefault();
			var tabPanel = tabBtn.closest( '.nvmd-panel' );
			if ( tabPanel ) {
				switchTab( tabPanel, tabBtn.getAttribute( 'data-nvmd-tab' ) );
			}
		}
	} );

	document.addEventListener( 'keydown', function ( event ) {
		if ( 'Tab' === event.key ) {
			var activePanel = document.querySelector( '.nvmd-panel.is-open' );
			if ( activePanel ) {
				var focusable = Array.from( activePanel.querySelectorAll( 'a[href], button, input, select, textarea' ) ).filter( function ( el ) { return ! el.disabled && el.getClientRects().length; } );
				var first = focusable[0], last = focusable[focusable.length - 1];
				if ( event.shiftKey && document.activeElement === first ) { event.preventDefault(); last.focus(); }
				if ( ! event.shiftKey && document.activeElement === last ) { event.preventDefault(); first.focus(); }
			}
		}
		if ( 'Escape' === event.key ) {
			closeAllPanels();
		}
	} );

	/**
	 * A failed login/register submit does a full-page redirect back with
	 * ?nvmd_member_notice=error in the URL (see class-member-controller.php),
	 * and the popup's own render() puts that error message inside
	 * templates/partials/login-popup.php — but every panel starts closed by
	 * default, so without this the visitor just sees the page reload with
	 * no visible feedback at all (the error is sitting in the DOM, just
	 * hidden). Auto-open whichever panel actually has a notice in it on
	 * page load, so the error is where they were just typing.
	 */
	function openPanelsWithNotices() {
		document.querySelectorAll( '.nvmd-panel' ).forEach( function ( panel ) {
			if ( panel.querySelector( '.woocommerce-error, .woocommerce-message' ) ) {
				openPanel( panel.id );
			}
		} );
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', openPanelsWithNotices );
	} else {
		openPanelsWithNotices();
	}

	window.NeverlandPanelToggle = { open: openPanel, close: closePanel };
} )();
