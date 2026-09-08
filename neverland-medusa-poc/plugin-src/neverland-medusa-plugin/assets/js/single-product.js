/**
 * Neverland Medusa Bridge — single product widget variant selector.
 *
 * Phase 3. Plain vanilla JS, no build step / no framework, matching the
 * rest of this plugin's "server does the work, JS is a light touch"
 * approach (Phase 2's cart/checkout is plain form POSTs with no JS at
 * all). This file only swaps the hidden `variant_id` input and the
 * displayed price when a visitor changes an option <select> (e.g. Size) —
 * it does not touch the add-to-cart form's submit behavior, which is a
 * normal POST to admin-post.php exactly like templates/product-grid.php.
 *
 * Each `.neverland-medusa-single-product` wrapper carries a
 * `data-nvmd-variant-map` JSON attribute, built server-side in
 * templates/single-product-widget.php, shaped like:
 *   { "<sorted option-value ids joined by |>": { "id": "<variant id>", "price": "10.00 EUR" }, ... }
 * Multiple widget instances on the same page are each initialized
 * independently.
 *
 * 2026-08-19: also runs updateForSelection() once at init (matching
 * production's real WooCommerce behavior, which starts on an unselected
 * placeholder and disables add-to-cart until a real choice is made — see
 * the template's own docblock), and wires up the quantity +/- step buttons.
 */
( function () {
	'use strict';

	function initSingleProductWidget( wrapper ) {
		// The element carrying data-nvmd-variant-map is a descendant of
		// `wrapper` (e.g. the div.product card), not `wrapper` itself, so
		// this has to search rather than call getAttribute() directly on
		// `wrapper`.
		var mapEl  = wrapper.querySelector( '[data-nvmd-variant-map]' );
		var mapAttr = mapEl ? mapEl.getAttribute( 'data-nvmd-variant-map' ) : null;

		var variantMap = {};
		if ( mapAttr ) {
			try {
				variantMap = JSON.parse( mapAttr );
			} catch ( e ) {
				variantMap = {};
			}
		}

		var optionSelects = wrapper.querySelectorAll( '[data-nvmd-option-select]' );

		var variantInput   = wrapper.querySelector( '[data-nvmd-variant-input]' );
		var priceEl        = wrapper.querySelector( '[data-nvmd-price]' );
		var addToCartButton = wrapper.querySelector( '[data-nvmd-add-to-cart-button]' );

		function currentVariantKey() {
			var ids = [];

			for ( var i = 0; i < optionSelects.length; i++ ) {
				ids.push( optionSelects[ i ].value );
			}

			ids.sort();

			return ids.join( '|' );
		}

		function updateForSelection() {
			var key     = currentVariantKey();
			var variant = variantMap[ key ];

			if ( variant ) {
				if ( variantInput ) {
					// 已售完的組合不把 variant id 寫進隱藏欄位——「立即結帳」
					// 這個按鈕本來就不會被停用（見下面 else 分支的說明），
					// 靠清空這個值讓後端 handle_add_to_cart() 的「缺
					// variant_id」檢查擋下來，不是靠前端 disabled 屬性。
					variantInput.value = variant.sold_out ? '' : variant.id;
				}
				if ( priceEl && variant.price ) {
					priceEl.textContent = variant.price;
				}
				if ( variant.price ) {
					var pagePrices = document.querySelectorAll( '[data-nvmd-price]' );
					for ( var p = 0; p < pagePrices.length; p++ ) {
						pagePrices[ p ].textContent = variant.price;
					}
				}
				if ( addToCartButton ) {
					addToCartButton.disabled = !! variant.sold_out;
					addToCartButton.textContent = variant.sold_out ? '已售完' : '加入購物車';
				}
			} else {
				// No match either means nothing is selected yet (the
				// placeholder "請選取一個選項" option, matching
				// production's real WooCommerce behavior — see this file's
				// docblock) or, in principle, a combination that doesn't map
				// to any variant. Either way, fail safe: no stale variant id
				// can be submitted.
				//
				// Only add-to-cart is disabled here — checked directly
				// against production's real DOM (view-source on a variable
				// product): its "加入購物車" button gets a `disabled`
				// class/attribute, but "立即結帳" (the separate
				// neverland-buy-now plugin's button) never does, in any
				// state. Matching that exactly rather than our own
				// assumption of "both should behave the same".
				if ( variantInput ) {
					variantInput.value = '';
				}
				if ( addToCartButton ) {
					addToCartButton.disabled = true;
				}
			}
		}

		for ( var j = 0; j < optionSelects.length; j++ ) {
			optionSelects[ j ].addEventListener( 'change', updateForSelection );
		}

		// Apply the initial disabled state immediately (only relevant when
		// there are options to choose — a single-variant product has no
		// optionSelects at all and its buttons stay enabled as rendered).
		if ( optionSelects.length ) {
			updateForSelection();
		}

		var qtyInput = wrapper.querySelector( '[data-nvmd-qty-input]' );
		var qtySteps = wrapper.querySelectorAll( '[data-nvmd-qty-step]' );
		for ( var q = 0; q < qtySteps.length; q++ ) {
			qtySteps[ q ].addEventListener( 'click', function () {
				if ( ! qtyInput ) {
					return;
				}
				var step    = parseInt( this.getAttribute( 'data-nvmd-qty-step' ), 10 ) || 0;
				var min     = parseInt( qtyInput.getAttribute( 'min' ), 10 ) || 1;
				var current = parseInt( qtyInput.value, 10 ) || min;
				var next    = current + step;
				qtyInput.value = next < min ? min : next;
			} );
		}

		var mainImage = wrapper.querySelector( '.nvmd-product-single__main-image' );
		var mainImageLink = wrapper.querySelector( '.nvmd-product-single__main-image-link' );
		var galleryEl = wrapper.querySelector( '.nvmd-product-single__gallery' );
		var thumbnails = wrapper.querySelectorAll( '[data-nvmd-gallery-image]' );
		var galleryUrls = [];
		for ( var imageIndex = 0; imageIndex < thumbnails.length; imageIndex++ ) {
			var galleryUrl = thumbnails[ imageIndex ].getAttribute( 'data-nvmd-gallery-image' );
			if ( galleryUrl ) { galleryUrls.push( galleryUrl ); }
		}
		if ( ! galleryUrls.length && mainImageLink && mainImageLink.href ) {
			galleryUrls.push( mainImageLink.href );
		}

		function showGalleryImage( index ) {
			if ( ! galleryUrls.length ) { return; }
			index = ( index + galleryUrls.length ) % galleryUrls.length;
			var imageUrl = galleryUrls[ index ];
			if ( mainImage ) { mainImage.src = imageUrl; }
			if ( mainImageLink ) { mainImageLink.href = imageUrl; }
			for ( var i = 0; i < thumbnails.length; i++ ) {
				thumbnails[ i ].classList.toggle( 'is-active', thumbnails[ i ].getAttribute( 'data-nvmd-gallery-image' ) === imageUrl );
			}
		}

		function currentGalleryIndex() {
			var currentUrl = mainImageLink ? mainImageLink.href : galleryUrls[ 0 ];
			var index      = galleryUrls.indexOf( currentUrl );
			return index < 0 ? 0 : index;
		}

		for ( var k = 0; k < thumbnails.length; k++ ) {
			thumbnails[ k ].addEventListener( 'click', function () {
				showGalleryImage( galleryUrls.indexOf( this.getAttribute( 'data-nvmd-gallery-image' ) ) );
			} );
		}

		// Click arrows for mouse/desktop users — the inline gallery's only
		// other way to browse without a touchscreen is clicking a thumbnail
		// dot, which isn't obvious as "next/previous" the way arrows are.
		var galleryNavPrevious = wrapper.querySelector( '[data-nvmd-gallery-nav="previous"]' );
		var galleryNavNext     = wrapper.querySelector( '[data-nvmd-gallery-nav="next"]' );
		if ( galleryNavPrevious ) {
			galleryNavPrevious.addEventListener( 'click', function () { showGalleryImage( currentGalleryIndex() - 1 ); } );
		}
		if ( galleryNavNext ) {
			galleryNavNext.addEventListener( 'click', function () { showGalleryImage( currentGalleryIndex() + 1 ); } );
		}

		if ( mainImageLink && galleryUrls.length ) {
			mainImageLink.setAttribute( 'aria-label', '放大商品圖片' );
			mainImageLink.addEventListener( 'click', function ( event ) {
				event.preventDefault();
				var selectedUrl = mainImageLink.href || galleryUrls[0];
				var selectedIndex = galleryUrls.indexOf( selectedUrl );
				openLightbox( galleryUrls, selectedIndex < 0 ? 0 : selectedIndex, mainImageLink );
			} );
		}

		// Swipe directly on the inline gallery image too, not just inside the
		// fullscreen lightbox — a visitor's first instinct on a phone is to
		// swipe the product photo itself before ever tapping it open. Same
		// horizontal-delta/threshold/vertical-guard logic as the lightbox.
		if ( galleryEl && galleryUrls.length > 1 ) {
			var galleryTouchStartX = null;
			var galleryTouchStartY = null;
			galleryEl.addEventListener( 'touchstart', function ( event ) {
				if ( 1 !== event.touches.length ) { return; }
				galleryTouchStartX = event.touches[ 0 ].clientX;
				galleryTouchStartY = event.touches[ 0 ].clientY;
			}, { passive: true } );
			galleryEl.addEventListener( 'touchend', function ( event ) {
				if ( null === galleryTouchStartX ) { return; }
				var touch  = event.changedTouches[ 0 ];
				var deltaX = touch.clientX - galleryTouchStartX;
				var deltaY = touch.clientY - galleryTouchStartY;
				galleryTouchStartX = null;
				galleryTouchStartY = null;
				if ( Math.abs( deltaX ) < 40 || Math.abs( deltaX ) < Math.abs( deltaY ) ) { return; }
				showGalleryImage( currentGalleryIndex() + ( deltaX < 0 ? 1 : -1 ) );
			} );
		}

		var tabs = wrapper.querySelectorAll( '[data-nvmd-tab]' );
		for ( var l = 0; l < tabs.length; l++ ) {
			tabs[ l ].addEventListener( 'click', function () {
				var target = this.getAttribute( 'data-nvmd-tab' );
				var allTabs = wrapper.querySelectorAll( '[data-nvmd-tab]' ); var panels = wrapper.querySelectorAll( '[data-nvmd-tab-panel]' );
				for ( var i = 0; i < allTabs.length; i++ ) { allTabs[ i ].classList.toggle( 'is-active', allTabs[ i ] === this ); }
				for ( var j = 0; j < panels.length; j++ ) { panels[ j ].classList.toggle( 'is-active', panels[ j ].getAttribute( 'data-nvmd-tab-panel' ) === target ); }
			} );
		}
	}

	function openLightbox( urls, startIndex, returnFocus ) {
		var currentIndex = startIndex;
		var dialog = document.createElement( 'div' );
		dialog.className = 'nvmd-lightbox';
		dialog.setAttribute( 'role', 'dialog' );
		dialog.setAttribute( 'aria-modal', 'true' );
		dialog.setAttribute( 'aria-label', '商品圖片燈箱' );
		dialog.innerHTML = '<button type="button" class="nvmd-lightbox__close" aria-label="關閉">×</button>' +
			'<button type="button" class="nvmd-lightbox__previous" aria-label="上一張">‹</button>' +
			'<img class="nvmd-lightbox__image" alt="" />' +
			'<button type="button" class="nvmd-lightbox__next" aria-label="下一張">›</button>';

		var image = dialog.querySelector( '.nvmd-lightbox__image' );
		var previous = dialog.querySelector( '.nvmd-lightbox__previous' );
		var next = dialog.querySelector( '.nvmd-lightbox__next' );
		var close = dialog.querySelector( '.nvmd-lightbox__close' );

		function show( index ) {
			currentIndex = ( index + urls.length ) % urls.length;
			image.src = urls[ currentIndex ];
			previous.hidden = urls.length < 2;
			next.hidden = urls.length < 2;
		}
		function dismiss() {
			document.removeEventListener( 'keydown', onKeyDown );
			document.body.classList.remove( 'nvmd-lightbox-open' );
			dialog.remove();
			if ( returnFocus ) { returnFocus.focus(); }
		}
		function onKeyDown( event ) {
			if ( 'Escape' === event.key ) { dismiss(); }
			if ( 'ArrowLeft' === event.key ) { show( currentIndex - 1 ); }
			if ( 'ArrowRight' === event.key ) { show( currentIndex + 1 ); }
		}

		previous.addEventListener( 'click', function () { show( currentIndex - 1 ); } );
		next.addEventListener( 'click', function () { show( currentIndex + 1 ); } );
		close.addEventListener( 'click', dismiss );
		dialog.addEventListener( 'click', function ( event ) { if ( event.target === dialog ) { dismiss(); } } );
		document.addEventListener( 'keydown', onKeyDown );

		// Touch swipe: click-only ‹/› buttons don't match how a phone user
		// actually expects to browse a fullscreen gallery. Track the
		// horizontal distance of one finger from touchstart to touchend and
		// treat anything past a small threshold as a swipe rather than a
		// tap, so an accidental few-pixel wobble doesn't flip the image.
		var touchStartX = null;
		var touchStartY = null;
		dialog.addEventListener( 'touchstart', function ( event ) {
			if ( 1 !== event.touches.length ) { return; }
			touchStartX = event.touches[ 0 ].clientX;
			touchStartY = event.touches[ 0 ].clientY;
		}, { passive: true } );
		dialog.addEventListener( 'touchend', function ( event ) {
			if ( null === touchStartX ) { return; }
			var touch  = event.changedTouches[ 0 ];
			var deltaX = touch.clientX - touchStartX;
			var deltaY = touch.clientY - touchStartY;
			touchStartX = null;
			touchStartY = null;
			if ( Math.abs( deltaX ) < 40 || Math.abs( deltaX ) < Math.abs( deltaY ) ) { return; }
			show( currentIndex + ( deltaX < 0 ? 1 : -1 ) );
		} );
		document.body.appendChild( dialog );
		document.body.classList.add( 'nvmd-lightbox-open' );
		show( currentIndex );
		close.focus();
	}

	function init() {
		var wrappers = document.querySelectorAll( '.neverland-medusa-single-product' );

		for ( var i = 0; i < wrappers.length; i++ ) {
			initSingleProductWidget( wrappers[ i ] );
		}
	}

	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}

	// Quick View (assets/js/quick-view.js) injects a fresh
	// `.neverland-medusa-single-product` wrapper into the DOM long after
	// this file's own DOMContentLoaded-time init() has already run, so that
	// pass never sees it. Exposed here so quick-view.js can wire up just
	// the wrapper it just inserted, instead of this file re-scanning the
	// whole document (which would double-bind listeners on any
	// `.neverland-medusa-single-product` already on the page, e.g. a real
	// /product/{handle}/ page whose "相關商品" list opens a quick view).
	window.NeverlandMedusaSingleProduct = {
		initSingleProductWidget: initSingleProductWidget,
	};
} )();
