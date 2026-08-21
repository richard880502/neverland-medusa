/**
 * Checkout + cart page behaviour.
 *
 * 刻意寫成無相依的原生 JS：結帳頁在 WooCommerce 停用後仍要能運作，
 * 而 WooCommerce 的 checkout.js 與它的 jQuery 相依屆時都會消失。同一支
 * 檔案也會在購物車頁載入（class-checkout-assets.php 的
 * is_medusa_commerce_page() 本來就把 medusa_cart 跟 medusa_checkout 兩個
 * 短代碼頁面都算進去），所以第三個功能是購物車頁專用。
 *
 * 目前負責四件事：
 * 1. 付款方式說明區塊的顯示切換（對應 WooCommerce 的 payment_box 行為）
 * 2. 選超商取貨時隱藏收件地址欄位（對應正式站 ry-woocommerce-tools 的
 *    `ry-cvs-hide` 行為）
 * 3. 勾選「運送到不同的地址？」才展開收件人姓名/電話/地址欄位（對應
 *    WooCommerce 核心 checkout.js 的同名行為——這裡走完全自訂結帳流程，
 *    沒有載入 WC 那支腳本，所以要自己補這段）
 * 4. 購物車頁選了不同貨運方式就自動送出表單重新計算（對應正式站購物車頁
 *    用 AJAX 即時更新運費的體驗）——只認 `.neverland-medusa-cart__shipping-form`
 *    這個購物車頁專屬的 class，刻意不用泛用的 `.shipping_method`，因為結帳頁
 *    也有同名 class 的 radio，但那些是整份訂單表單的一部分，選了就自動送出
 *    會在填完地址前就把不完整的訂單交出去。
 */

( function () {
	"use strict";

	/**
	 * 付款方式切換時，只顯示被選中那一項的說明。
	 */
	function initPaymentMethods() {
		var radios = document.querySelectorAll( 'input[name="payment_method"]' );

		if ( ! radios.length ) {
			return;
		}

		function sync() {
			radios.forEach( function ( radio ) {
				var box = radio
					.closest( '.wc_payment_method' )
					.querySelector( '.payment_box' );

				if ( box ) {
					box.style.display = radio.checked ? '' : 'none';
				}
			} );
		}

		radios.forEach( function ( radio ) {
			radio.addEventListener( 'change', sync );
		} );

		sync();
	}

	/**
	 * 選了超商取貨時，收件地址欄位沒有意義（貨寄到門市），要隱藏並解除必填。
	 *
	 * 判斷依據是運送選項名稱是否包含「超商」——Medusa 的 shipping option
	 * 沒有「是否為超商取貨」的原生旗標，所以先用名稱比對。等 B3 的物流
	 * 模組把 metadata 帶進來之後，改讀 data-attribute 會更穩。
	 *
	 * TODO(B3): 改用 shipping option 的 metadata 判斷，不要依賴名稱。
	 */
	function initCvsToggle() {
		var shippingRadios = document.querySelectorAll( '.shipping_method' );
		var hideable = document.querySelectorAll( '.form-row.ry-cvs-hide' );

		if ( ! shippingRadios.length || ! hideable.length ) {
			return;
		}

		function isCvsOption( radio ) {
			var label = document.querySelector( 'label[for="' + radio.id + '"]' );
			var text = label ? label.textContent : '';
			return text.indexOf( '超商' ) !== -1;
		}

		function sync() {
			var selected = null;

			shippingRadios.forEach( function ( radio ) {
				if ( radio.checked ) {
					selected = radio;
				}
			} );

			var hide = selected ? isCvsOption( selected ) : false;

			hideable.forEach( function ( row ) {
				row.classList.toggle( 'is-hidden', hide );

				// 隱藏的欄位不能維持 required，否則表單會因為看不見的
				// 必填欄位而無法送出，而且瀏覽器的錯誤提示會指向一個
				// 使用者根本看不到的元素。
				var input = row.querySelector( 'input, textarea, select' );

				if ( ! input ) {
					return;
				}

				if ( hide ) {
					if ( input.hasAttribute( 'required' ) ) {
						input.dataset.wasRequired = '1';
						input.removeAttribute( 'required' );
					}
				} else if ( input.dataset.wasRequired === '1' ) {
					input.setAttribute( 'required', 'required' );
					delete input.dataset.wasRequired;
				}
			} );
		}

		shippingRadios.forEach( function ( radio ) {
			radio.addEventListener( 'change', sync );
		} );

		sync();
	}

	/**
	 * 「運送到不同的地址？」核取方塊——只有勾選時才展開收件人姓名/電話/
	 * 地址欄位，跟 initCvsToggle() 同一套「切 class + 暫時解除 required」
	 * 手法，欄位隱藏時不能維持必填，否則表單會卡在使用者看不到的欄位上
	 * 送不出去。
	 */
	function initShipToDifferentAddressToggle() {
		var checkbox = document.getElementById( 'ship-to-different-address-checkbox' );
		var container = document.querySelector( '.shipping_address' );

		if ( ! checkbox || ! container ) {
			return;
		}

		function sync() {
			var show = checkbox.checked;

			container.classList.toggle( 'is-hidden', ! show );

			container.querySelectorAll( 'input, textarea, select' ).forEach( function ( input ) {
				if ( ! show ) {
					if ( input.hasAttribute( 'required' ) ) {
						input.dataset.wasRequired = '1';
						input.removeAttribute( 'required' );
					}
				} else if ( input.dataset.wasRequired === '1' ) {
					input.setAttribute( 'required', 'required' );
					delete input.dataset.wasRequired;
				}
			} );
		}

		checkbox.addEventListener( 'change', sync );

		sync();
	}

	/**
	 * 購物車頁：選了不同貨運方式，直接送出那個小表單，不用額外按「更新」。
	 */
	function initCartShippingAutoSubmit() {
		var form = document.querySelector( '.neverland-medusa-cart__shipping-form' );

		if ( ! form ) {
			return;
		}

		var radios = form.querySelectorAll( 'input[name="shipping_option_id"]' );

		radios.forEach( function ( radio ) {
			radio.addEventListener( 'change', function () {
				form.submit();
			} );
		} );
	}

	function init() {
		initPaymentMethods();
		initCvsToggle();
		initShipToDifferentAddressToggle();
		initCartShippingAutoSubmit();
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
