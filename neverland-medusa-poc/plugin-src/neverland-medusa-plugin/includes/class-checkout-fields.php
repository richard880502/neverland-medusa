<?php
/**
 * Checkout field definitions.
 *
 * 這裡是結帳欄位的**唯一來源**。樣板只負責渲染，不再硬寫欄位；
 * 要加減欄位、改順序、改必填、套不同版型，都只改這個檔案。
 *
 * 為什麼欄位 key 沿用 WooCommerce 的命名（billing_first_name…）：
 * 目標是相容 OceanWP 及任何針對 WooCommerce 寫的模板，那些模板的
 * CSS 與 JS 都以 `#billing_first_name_field`、`.form-row` 這類選擇器
 * 為準。沿用同一組 key 與 class，等於免費得到既有樣式；換模板時
 * 換的是 CSS，不是這裡的 PHP。
 *
 * 欄位定義取自正式站實測（2026-08-15 稽核 `wc_fields_billing` /
 * `wc_fields_shipping` 與 `ry-woocommerce-tools` 設定），刻意連
 * 「姓氏與公司名稱停用」「國家寫死 TW 且隱藏」「縣市為純文字」
 * 這些台灣在地化行為都照搬，讓顧客感受不到切換。
 *
 * @package Neverland_Medusa
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Checkout_Fields {

	/**
	 * 讓外部（含日後的設定頁）覆寫欄位定義用的 filter 名稱。
	 */
	const FILTER_FIELDS = 'neverland_medusa_checkout_fields';

	/**
	 * 帳單欄位。
	 *
	 * priority 沿用正式站的間隔 10 排法，方便日後插欄位而不必重排。
	 *
	 * 每個欄位的鍵：
	 * - label / placeholder：顯示文字
	 * - type：text | tel | email | textarea | hidden
	 * - required：是否必填
	 * - class：附加在 <p class="form-row ..."> 上的 class 陣列
	 * - autocomplete：瀏覽器自動填入提示
	 * - validate：前端/後端驗證規則，會轉成 `validate-<rule>` class
	 * - medusa：對應到 Medusa 的哪個欄位；null 表示要存進 metadata
	 * - metadata_key：medusa 為 null 時，存進 cart.metadata 的鍵名
	 *
	 * @return array
	 */
	public static function billing_fields() {
		return array(
			'billing_first_name' => array(
				'label'        => __( '姓名', 'neverland-medusa' ),
				'type'         => 'text',
				'required'     => true,
				'priority'     => 10,
				'class'        => array( 'form-row-wide' ),
				'autocomplete' => 'given-name',
				'medusa'       => 'first_name',
			),
			'billing_phone'      => array(
				'label'        => __( '聯絡電話', 'neverland-medusa' ),
				'type'         => 'tel',
				'required'     => true,
				'priority'     => 20,
				'class'        => array( 'form-row-wide' ),
				'autocomplete' => 'tel',
				'validate'     => array( 'phone' ),
				'medusa'       => 'phone',
			),
			'billing_email'      => array(
				'label'        => __( '電子郵件地址', 'neverland-medusa' ),
				'type'         => 'email',
				'required'     => true,
				'priority'     => 30,
				'class'        => array( 'form-row-wide' ),
				'autocomplete' => 'email username',
				'validate'     => array( 'email' ),
				// Email 存在 cart 本身，不在 address 裡。
				'medusa'       => 'cart_email',
			),
			'billing_lineid'     => array(
				'label'       => __( 'Line ID帳號', 'neverland-medusa' ),
				'placeholder' => __( '請填入LINE ID', 'neverland-medusa' ),
				'type'        => 'text',
				'required'    => false,
				'priority'    => 40,
				'class'       => array( 'form-row-wide' ),
				// Medusa 沒有原生欄位。key 沿用正式站命名，日後比對舊訂單
				// meta（_billing_lineid）時對得起來。
				'medusa'      => null,
				'metadata_key' => 'billing_lineid',
			),
			'billing_postcode'   => array(
				'label'        => __( '郵遞區號', 'neverland-medusa' ),
				'type'         => 'text',
				'required'     => true,
				'priority'     => 50,
				'class'        => array( 'form-row-wide', 'address-field' ),
				'autocomplete' => 'postal-code',
				'validate'     => array( 'postcode' ),
				'medusa'       => 'postal_code',
			),
			'billing_city'       => array(
				// 正式站把 city 當「鄉鎮市區」用，state 當「縣 / 市」用。
				// 這與 Medusa 的 city/province 語意不同，但為了與既有訂單
				// 資料一致，這裡照搬正式站的用法。
				'label'        => __( '鄉鎮市區', 'neverland-medusa' ),
				'type'         => 'text',
				'required'     => true,
				'priority'     => 60,
				'class'        => array( 'form-row-wide', 'address-field' ),
				'autocomplete' => 'address-level3',
				'medusa'       => 'city',
			),
			'billing_state'      => array(
				'label'        => __( '縣 / 市', 'neverland-medusa' ),
				// 刻意用 text 而非 select：WooCommerce 的 i18n/states.php
				// 根本沒有 TW 的縣市清單，正式站一直是純文字輸入。改成
				// 下拉選單屬於「新增功能」，會讓舊訂單的自由文字對不上。
				'type'         => 'text',
				'required'     => true,
				'priority'     => 70,
				'class'        => array( 'form-row-wide', 'address-field' ),
				'autocomplete' => 'address-level1',
				'medusa'       => 'province',
			),
			'billing_address_1'  => array(
				'label'        => __( '街道地址', 'neverland-medusa' ),
				'placeholder'  => __( '門牌號碼與街道名稱', 'neverland-medusa' ),
				'type'         => 'text',
				'required'     => true,
				'priority'     => 80,
				'class'        => array( 'form-row-wide', 'address-field' ),
				'autocomplete' => 'address-line1',
				'medusa'       => 'address_1',
			),
			'billing_address_2'  => array(
				'label'        => __( '公寓、套房、大樓名稱等', 'neverland-medusa' ),
				'placeholder'  => __( '公寓、套房、大樓名稱等(選填)', 'neverland-medusa' ),
				'type'         => 'text',
				'required'     => false,
				'priority'     => 90,
				'class'        => array( 'form-row-wide', 'address-field' ),
				'autocomplete' => 'address-line2',
				'medusa'       => 'address_2',
			),
			'billing_country'    => array(
				// 正式站用 ry-woocommerce-tools 把國家欄位藏起來、值寫死 TW。
				// 商店只賣台灣，顯示國家選單只會增加填錯的機會。
				'label'    => __( '國家/地區', 'neverland-medusa' ),
				'type'     => 'hidden',
				'required' => false,
				'priority' => 120,
				'default'  => 'tw',
				'medusa'   => 'country_code',
			),
		);
	}

	/**
	 * 運送欄位。
	 *
	 * 只在「運送到不同的地址」勾選時才會送出；未勾選時後端直接沿用
	 * 帳單地址（與正式站 `ship_to_destination = billing` 行為一致）。
	 *
	 * 正式站在這一區同時存在兩個電話欄位（自訂的 `shipping_cus_phone`
	 * 與 ry 外掛補回的 `shipping_phone`），是兩個外掛互相覆蓋的產物。
	 * 這裡只保留一個，key 取正式站的自訂欄位名以便對照舊訂單。
	 *
	 * @return array
	 */
	public static function shipping_fields() {
		return array(
			'shipping_first_name' => array(
				'label'       => __( '收件人姓名', 'neverland-medusa' ),
				'placeholder' => __( '請填寫收件人姓名', 'neverland-medusa' ),
				'type'        => 'text',
				'required'    => true,
				'priority'    => 10,
				'class'       => array( 'form-row-wide' ),
				'medusa'      => 'first_name',
			),
			'shipping_cus_phone'  => array(
				'label'       => __( '收件人電話', 'neverland-medusa' ),
				'placeholder' => __( '請填寫收件人連絡電話', 'neverland-medusa' ),
				'type'        => 'tel',
				'required'    => true,
				'priority'    => 20,
				'class'       => array( 'form-row-wide' ),
				'validate'    => array( 'phone' ),
				'medusa'      => 'phone',
			),
			'shipping_postcode'   => array(
				'label'    => __( '郵遞區號', 'neverland-medusa' ),
				'type'     => 'text',
				'required' => true,
				'priority' => 30,
				// ry-cvs-hide：選超商取貨時由 JS 隱藏並改為非必填。
				'class'    => array( 'form-row-wide', 'address-field', 'ry-cvs-hide' ),
				'validate' => array( 'postcode' ),
				'medusa'   => 'postal_code',
			),
			'shipping_city'       => array(
				'label'    => __( '鄉鎮市區', 'neverland-medusa' ),
				'type'     => 'text',
				'required' => true,
				'priority' => 40,
				'class'    => array( 'form-row-wide', 'address-field', 'ry-cvs-hide' ),
				'medusa'   => 'city',
			),
			'shipping_state'      => array(
				'label'    => __( '縣 / 市', 'neverland-medusa' ),
				'type'     => 'text',
				'required' => true,
				'priority' => 50,
				'class'    => array( 'form-row-wide', 'address-field', 'ry-cvs-hide' ),
				'medusa'   => 'province',
			),
			'shipping_address_1'  => array(
				'label'       => __( '街道地址', 'neverland-medusa' ),
				'placeholder' => __( '門牌號碼與街道名稱', 'neverland-medusa' ),
				'type'        => 'text',
				'required'    => true,
				'priority'    => 60,
				'class'       => array( 'form-row-wide', 'address-field', 'ry-cvs-hide' ),
				'medusa'      => 'address_1',
			),
			'shipping_address_2'  => array(
				'label'       => __( '公寓、套房、大樓名稱等', 'neverland-medusa' ),
				'placeholder' => __( '公寓、套房、大樓名稱等(選填)', 'neverland-medusa' ),
				'type'        => 'text',
				'required'    => false,
				'priority'    => 70,
				'class'       => array( 'form-row-wide', 'address-field', 'ry-cvs-hide' ),
				'medusa'      => 'address_2',
			),
			'shipping_country'    => array(
				'label'    => __( '國家/地區', 'neverland-medusa' ),
				'type'     => 'hidden',
				'required' => false,
				'priority' => 100,
				'default'  => 'tw',
				'medusa'   => 'country_code',
			),
		);
	}

	/**
	 * 訂單附加欄位（訂單備註）。
	 *
	 * @return array
	 */
	public static function additional_fields() {
		return array(
			'order_comments' => array(
				'label'        => __( '訂單備註', 'neverland-medusa' ),
				'placeholder'  => __( '訂單的特殊需求，例如希望的送達時間。', 'neverland-medusa' ),
				'type'         => 'textarea',
				'required'     => false,
				'priority'     => 10,
				'class'        => array( 'notes' ),
				'medusa'       => null,
				'metadata_key' => 'order_comments',
			),
		);
	}

	/**
	 * 付款方式。
	 *
	 * 對應正式站啟用中的四種（實測 `woocommerce_ry_ecpay_*_settings` 與
	 * `woocommerce_bacs_settings`）。除了銀行轉帳，其餘都走綠界 AIO 的
	 * 同一組 API，差別只在送出的 `ChoosePayment` 參數。
	 *
	 * - id：送給 Medusa payment session 的付款方式代號
	 * - choose_payment：綠界 AIO 的 ChoosePayment 值；null 表示不經綠界
	 * - async：是否為非同步付款（下單當下拿不到錢）
	 *
	 * ⚠️ 非同步付款（ATM／超商條碼）的訂單生命週期與信用卡不同：客人
	 * 先拿到虛擬帳號或條碼，可能三天後才繳費。後端要能停在「待付款」
	 * 並等第二次回呼，這部分由 Medusa 的 ecpay-payment 模組負責。
	 *
	 * @return array
	 */
	public static function payment_methods() {
		// 正式站的 ry-woocommerce-tools 幾個綠界方式共用同一張
		// assets/icons/ecpay_logo.png（100x34），已複製進本外掛的
		// assets/images/ecpay-logo.png，不依賴該外掛日後是否還在。
		// 銀行轉帳不經綠界，維持無 icon（與正式站 WooCommerce 原生
		// bacs 閘道一致）。
		$ecpay_icon = NEVERLAND_MEDUSA_URL . 'assets/images/ecpay-logo.png';

		return array(
			'ecpay_credit'  => array(
				'title'          => __( '綠界信用卡', 'neverland-medusa' ),
				'description'    => __( '使用信用卡付款', 'neverland-medusa' ),
				'choose_payment' => 'Credit',
				'async'          => false,
				'priority'       => 10,
				'enabled'        => true,
				'icon'           => $ecpay_icon,
			),
			'ecpay_barcode' => array(
				'title'          => __( '綠界超商條碼', 'neverland-medusa' ),
				'description'    => __( '取得繳費條碼後，請於期限內至便利商店繳費。', 'neverland-medusa' ),
				'choose_payment' => 'BARCODE',
				'async'          => true,
				'priority'       => 20,
				'enabled'        => true,
				'icon'           => $ecpay_icon,
			),
			'ecpay_cvs'     => array(
				'title'          => __( '綠界超商代碼', 'neverland-medusa' ),
				'description'    => __( '取得繳費代碼後，請於期限內至便利商店臨櫃繳費。', 'neverland-medusa' ),
				'choose_payment' => 'CVS',
				'async'          => true,
				'priority'       => 25,
				'enabled'        => true,
				'icon'           => $ecpay_icon,
			),
			'bacs'          => array(
				// 不經綠界，純人工對帳。
				'title'          => __( '銀行轉帳', 'neverland-medusa' ),
				'description'    => __( '請於下單後三日內完成匯款，並與客服確認帳號末五碼。', 'neverland-medusa' ),
				'choose_payment' => null,
				'async'          => true,
				'priority'       => 30,
				'enabled'        => true,
			),
			'ecpay_atm'     => array(
				'title'          => __( '綠界 ATM 櫃員機', 'neverland-medusa' ),
				'description'    => __( '取得虛擬帳號後，請於期限內完成轉帳。', 'neverland-medusa' ),
				'choose_payment' => 'ATM',
				'async'          => true,
				'priority'       => 40,
				'enabled'        => true,
				'icon'           => $ecpay_icon,
			),
		);
	}

	/**
	 * 已啟用、已排序的付款方式。
	 *
	 * @return array
	 */
	public static function get_payment_methods() {
		$methods = array_filter(
			self::payment_methods(),
			static function ( $method ) {
				return ! empty( $method['enabled'] );
			}
		);

		/**
		 * 讓站方調整付款方式（例如暫時停用某一種）。
		 *
		 * @param array $methods
		 */
		$methods = apply_filters( 'neverland_medusa_payment_methods', $methods );

		uasort(
			$methods,
			static function ( $a, $b ) {
				return ( $a['priority'] ?? 0 ) <=> ( $b['priority'] ?? 0 );
			}
		);

		return $methods;
	}

	/**
	 * 取得某一區塊、已排序且套用過 filter 的欄位。
	 *
	 * @param string $section billing | shipping | additional
	 * @return array
	 */
	public static function get( $section ) {
		switch ( $section ) {
			case 'billing':
				$fields = self::billing_fields();
				break;
			case 'shipping':
				$fields = self::shipping_fields();
				break;
			case 'additional':
				$fields = self::additional_fields();
				break;
			default:
				$fields = array();
		}

		/**
		 * 讓站方在不改這個檔案的前提下調整欄位。
		 *
		 * @param array  $fields
		 * @param string $section
		 */
		$fields = apply_filters( self::FILTER_FIELDS, $fields, $section );

		uasort(
			$fields,
			static function ( $a, $b ) {
				return ( $a['priority'] ?? 0 ) <=> ( $b['priority'] ?? 0 );
			}
		);

		return $fields;
	}

	/**
	 * 組出 <p> wrapper 的 class 字串。
	 *
	 * 疊加順序刻意與 WooCommerce 一致，讓既有主題 CSS 能命中：
	 * form-row → 欄位自訂 class → validate-required → validate-<rule>
	 *
	 * @param array $field
	 * @return string
	 */
	public static function wrapper_class( array $field ) {
		$classes = array_merge( array( 'form-row' ), (array) ( $field['class'] ?? array() ) );

		if ( ! empty( $field['required'] ) ) {
			$classes[] = 'validate-required';
		}

		foreach ( (array) ( $field['validate'] ?? array() ) as $rule ) {
			$classes[] = 'validate-' . $rule;
		}

		return implode( ' ', array_unique( array_filter( $classes ) ) );
	}
}
