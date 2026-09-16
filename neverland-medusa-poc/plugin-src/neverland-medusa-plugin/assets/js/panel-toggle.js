/**
 * Generic open/close chrome shared by the cart drawer and member popup
 * panels — mutual exclusivity (opening one closes the other), overlay
 * click / close button / Esc to dismiss — plus a small click-to-switch tab
 * toggle (`data-nvmd-tab`/`data-nvmd-tab-panel`) reused both by the member
 * popup's login/register switch (scoped to its `.nvmd-panel`) and by any
 * ordinary page section that opts in via `data-nvmd-tabs` (e.g. the coupon
 * wallet's 可使用／已使用／已失效 tabs — see class-coupon-wallet-shortcode.php).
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

		if ( id === 'nvmd-member-popup' && panel.dataset.memberEndpoint ) {
			var body = panel.querySelector( '.nvmd-panel__body' );
			body.innerHTML = '<p role="status">正在確認會員狀態…</p>';

			// 登入/註冊失敗後，admin-post.php 會把 ?nvmd_member_notice=error&nvmd_member_msg=...
			// 帶回目前頁面的網址列——但這個 AJAX 端點打的是完全不同的
			// admin-ajax.php URL，PHP 那邊看不到目前頁面網址列的參數，
			// 所以要自己從 location.search 讀出來，轉成 notice/msg 這兩個
			// 較短的參數名附加到 fetch 網址上（對應 functions.php 的
			// neverland_medusa_render_member_panel() 讀的 $_GET 鍵名）。
			var endpoint = panel.dataset.memberEndpoint;
			var pageParams = new URLSearchParams( window.location.search );
			var pageNotice = pageParams.get( 'nvmd_member_notice' );
			var pageMsg = pageParams.get( 'nvmd_member_msg' );
			if ( pageNotice ) {
				var extra = new URLSearchParams();
				extra.set( 'notice', pageNotice );
				if ( pageMsg ) {
					extra.set( 'msg', pageMsg );
				}
				endpoint += ( endpoint.indexOf( '?' ) === -1 ? '?' : '&' ) + extra.toString();
			}

			fetch( endpoint, { credentials: 'same-origin', cache: 'no-store' } )
				.then( function ( response ) { if ( ! response.ok ) throw new Error(); return response.json(); } )
				.then( function ( result ) {
					if ( ! result.success ) throw new Error();
					body.innerHTML = result.data.html;
					panel.querySelector( '.nvmd-panel__title' ).textContent = result.data.logged_in ? '會員中心' : '登入或建立會員';
				} )
				.catch( function () { body.innerHTML = '<p role="alert">暫時無法確認會員狀態，請關閉後再試。</p>'; } );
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

	function switchTab( scope, tabKey ) {
		scope.querySelectorAll( '[data-nvmd-tab]' ).forEach( function ( btn ) {
			btn.classList.toggle( 'is-active', btn.getAttribute( 'data-nvmd-tab' ) === tabKey );
		} );
		scope.querySelectorAll( '[data-nvmd-tab-panel]' ).forEach( function ( pane ) {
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
			// `.nvmd-panel`（登入/註冊彈窗)或任何掛了 `data-nvmd-tabs` 的
			// 一般頁面區塊都可以當分頁容器，不限定只能在彈窗裡用。
			var tabScope = tabBtn.closest( '[data-nvmd-tabs], .nvmd-panel' );
			if ( tabScope ) {
				switchTab( tabScope, tabBtn.getAttribute( 'data-nvmd-tab' ) );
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

	function openMemberPanelIfNoticed() {
		var params = new URLSearchParams( window.location.search );
		if ( params.get( 'nvmd_member_notice' ) && getPanel( 'nvmd-member-popup' ) ) {
			openPanel( 'nvmd-member-popup' );
		}
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', openPanelsWithNotices );
		document.addEventListener( 'DOMContentLoaded', openMemberPanelIfNoticed );
	} else {
		openPanelsWithNotices();
		openMemberPanelIfNoticed();
	}

	window.NeverlandPanelToggle = { open: openPanel, close: closePanel };
} )();
