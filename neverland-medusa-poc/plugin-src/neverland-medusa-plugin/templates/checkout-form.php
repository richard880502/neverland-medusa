<?php
/**
 * Checkout form template, used by the [medusa_checkout] shortcode when no
 * ?nvmd_order= is present in the URL.
 *
 * Expects in scope:
 * - $cart              Medusa cart array, or an error shape.
 * - $shipping_options   Array of Medusa shipping option objects for this cart
 *                        (from Neverland_Medusa_Client::get_shipping_options()).
 * - $cvs_map_urls          `logistics_sub_type => 電子地圖網址` map（例如
 *                           `UNIMARTC2C => ...`)，每個超商取貨出貨選項各自
 *                           一個連結。一般宅配選項不會出現在這個陣列裡。
 * - $ecpay_cvs_selection    購物車 metadata 裡已經選好的門市（`logistics_sub_type`／
 *                           `store_id`／`store_name`／`address`），選過才有值，
 *                           否則是 null。
 * - $notice / $notice_msg  Same as templates/cart.php — set after a failed
 *                           checkout submission redirects back here.
 * - $member_customer       Logged-in Medusa customer, or null for guests.
 * - $checkout_input_snapshot  This cart's last failed checkout attempt's
 *                           submitted field values (billing/shipping/
 *                           additional/ship_elsewhere), or null if there
 *                           wasn't one — see class-cart-controller.php's
 *                           save_checkout_input_snapshot()/
 *                           consume_checkout_input_snapshot() for why this
 *                           exists (2026-09-21: guests used to lose
 *                           everything they'd typed on any checkout
 *                           failure, since this form has no JS/session
 *                           state of its own).
 *
 * ## 超商取貨選店，為什麼不用 JS 顯示/隱藏
 *
 * 這個結帳表單一路刻意不用 JS/AJAX（見檔案開頭其他說明）。選店連結因此
 * **不管目前有沒有選到那個出貨選項都固定顯示**在每個超商選項底下——客人
 * 可能還沒決定選哪家，選店本身也是一個需要先完成的前提，不是選了才出現
 * 的次要動作。真正的把關在送出表單時（class-cart-controller.php 的
 * handle_checkout()）：選了超商取貨但門市跟選擇不吻合，會擋下並導回這頁。
 *
 * ## 版面為什麼長得像 WooCommerce
 *
 * 這份樣板的 DOM 結構與 class 名稱刻意逐項對齊 WooCommerce 的
 * `checkout/form-checkout.php`：`.col2-set#customer_details`、
 * `.woocommerce-billing-fields`、`#order_review`、`.shop_table` 等。
 *
 * 目的不是模仿外觀本身，而是**相容既有模板**：OceanWP（以及任何針對
 * WooCommerce 寫的佈景/模板）的結帳樣式都以這些選擇器為準，沿用同一組
 * class 等於免費得到完整版面，日後換模板也只換 CSS。
 *
 * ⚠️ OceanWP 的 woo 樣式（`assets/css/woo/woocommerce.min.css`）平常只在
 * `class_exists( 'WooCommerce' )` 時才會載入。WooCommerce 停用後檔案仍在
 * 佈景裡，只是沒人 enqueue —— 由本外掛的
 * `Neverland_Checkout_Assets::maybe_enqueue_theme_woo_styles()` 接手載入，
 * 所以停用 WooCommerce 後這個版面不會裸奔。
 *
 * 欄位不在這裡硬寫，全部來自 `Neverland_Checkout_Fields`。
 *
 * @package Neverland_Medusa
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$member_address = ! empty( $member_customer['addresses'][0] ) ? $member_customer['addresses'][0] : array();
$default_email  = $member_customer['email'] ?? '';
$default_name   = trim( ( $member_customer['first_name'] ?? '' ) . ' ' . ( $member_customer['last_name'] ?? '' ) );
$default_name   = $default_name ?: trim( ( $member_address['first_name'] ?? '' ) . ' ' . ( $member_address['last_name'] ?? '' ) );

// 會員既有地址帶入表單。key 對應 Neverland_Checkout_Fields 的欄位 key。
$billing_values = array(
	'billing_first_name' => $default_name,
	'billing_email'      => $default_email,
	'billing_postcode'   => $member_address['postal_code'] ?? '',
	'billing_city'       => $member_address['city'] ?? '',
	'billing_state'      => $member_address['province'] ?? '',
	'billing_address_1'  => $member_address['address_1'] ?? '',
	'billing_address_2'  => $member_address['address_2'] ?? '',
	'billing_phone'      => $member_address['phone'] ?? '',
	'billing_country'    => $member_address['country_code'] ?? 'tw',
);

$shipping_values   = array();
$additional_values = array();
$ship_elsewhere    = false;

/**
 * 2026-09-21：上一次結帳失敗時存下的表單內容（見
 * class-cart-shortcodes.php::render_checkout() 的說明)優先於上面的會員
 * 預設值——訪客剛打過的內容比「會員存的舊地址」更該顯示,會員也是同一個
 * 道理（他這次可能就是想跟預設地址不一樣才手動改過)。
 */
if ( ! empty( $checkout_input_snapshot ) ) {
	$billing_values    = array_merge( $billing_values, $checkout_input_snapshot['billing'] );
	$shipping_values   = $checkout_input_snapshot['shipping'];
	$additional_values = $checkout_input_snapshot['additional'];
	$ship_elsewhere    = $checkout_input_snapshot['ship_elsewhere'];
}

$currency = $cart['currency_code'] ?? null;

?>
<div class="woocommerce neverland-medusa-checkout">

	<?php if ( 'error' === $notice && $notice_msg ) : ?>
		<ul class="woocommerce-error" role="alert">
			<li><?php echo esc_html( $notice_msg ); ?></li>
		</ul>
	<?php endif; ?>

	<?php if ( ! empty( $cart['error'] ) ) : ?>

		<ul class="woocommerce-error" role="alert">
			<li>
				<?php
				echo esc_html(
					sprintf(
						/* translators: %s: error message from the Medusa API client */
						__( '無法讀取購物車：%s', 'neverland-medusa' ),
						$cart['message'] ?? __( 'unknown error', 'neverland-medusa' )
					)
				);
				?>
			</li>
		</ul>

	<?php elseif ( empty( $cart['items'] ) || ! is_array( $cart['items'] ) ) : ?>

		<p class="cart-empty woocommerce-info"><?php esc_html_e( '購物車是空的，請先加入商品後再結帳。', 'neverland-medusa' ); ?></p>

	<?php elseif ( empty( $shipping_options ) ) : ?>

		<ul class="woocommerce-error" role="alert">
			<li><?php esc_html_e( '目前沒有可用的出貨方式，請稍後再試。', 'neverland-medusa' ); ?></li>
		</ul>

	<?php else : ?>

		<?php if ( $member_customer ) : ?>
			<div class="woocommerce-info"><?php esc_html_e( '您正以會員身分結帳，這筆訂單會自動保存到會員中心。', 'neverland-medusa' ); ?></div>
		<?php endif; ?>

		<form
			name="checkout"
			method="post"
			class="checkout woocommerce-checkout"
			action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>"
		>
			<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Cart_Controller::CHECKOUT_ACTION ); ?>" />
			<input type="hidden" name="nvmd_checkout_page" value="<?php echo esc_url( get_permalink() ); ?>" />
			<?php wp_nonce_field( Neverland_Cart_Controller::CHECKOUT_ACTION, Neverland_Cart_Controller::CHECKOUT_NONCE_FIELD ); ?>

			<div class="col2-set" id="customer_details">
				<div class="col-1">
					<div class="woocommerce-billing-fields">
						<h3><?php esc_html_e( '帳單詳細資料', 'neverland-medusa' ); ?></h3>

						<div class="woocommerce-billing-fields__field-wrapper">
							<?php
							// 會員的 Email 由登入狀態決定，不讓改，避免訂單歸戶到別的帳號。
							$billing_fields = Neverland_Checkout_Fields::get( 'billing' );
							if ( $member_customer && isset( $billing_fields['billing_email'] ) ) {
								$billing_fields['billing_email']['readonly'] = true;
							}

							foreach ( $billing_fields as $key => $field ) {
								echo Neverland_Checkout_Field_Renderer::render( // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- renderer escapes internally.
									$key,
									$field,
									$billing_values[ $key ] ?? ''
								);
							}
							?>
						</div>
					</div>
				</div>

				<div class="col-2">
					<div class="woocommerce-shipping-fields">
						<h3 id="ship-to-different-address">
							<label class="woocommerce-form__label woocommerce-form__label-for-checkbox checkbox">
								<input
									id="ship-to-different-address-checkbox"
									class="woocommerce-form__input woocommerce-form__input-checkbox input-checkbox"
									type="checkbox"
									name="ship_to_different_address"
									value="1"
									<?php checked( $ship_elsewhere ); ?>
								/>
								<span><?php esc_html_e( '運送到不同的地址？', 'neverland-medusa' ); ?></span>
							</label>
						</h3>

						<div class="shipping_address">
							<div class="woocommerce-shipping-fields__field-wrapper">
								<?php
								echo Neverland_Checkout_Field_Renderer::render_section( 'shipping', $shipping_values ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- renderer escapes internally.
								?>
							</div>
						</div>
					</div>

					<div class="woocommerce-additional-fields">
						<div class="woocommerce-additional-fields__field-wrapper">
							<?php
							echo Neverland_Checkout_Field_Renderer::render_section( 'additional', $additional_values ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- renderer escapes internally.
							?>
						</div>
					</div>
				</div>
			</div>

			<h3 id="order_review_heading"><?php esc_html_e( '您的訂單', 'neverland-medusa' ); ?></h3>

			<div id="order_review" class="woocommerce-checkout-review-order">
				<table class="shop_table woocommerce-checkout-review-order-table">
					<thead>
						<tr>
							<th class="product-name"><?php esc_html_e( '商品', 'neverland-medusa' ); ?></th>
							<th class="product-total"><?php esc_html_e( '小計', 'neverland-medusa' ); ?></th>
						</tr>
					</thead>

					<tbody>
						<?php foreach ( $cart['items'] as $item ) : ?>
							<?php
							$title    = $item['product_title'] ?? $item['title'] ?? __( 'Untitled product', 'neverland-medusa' );
							$variant  = $item['variant_title'] ?? '';
							$quantity = isset( $item['quantity'] ) ? (int) $item['quantity'] : 0;
							$subtotal = $item['subtotal'] ?? null;
							?>
							<tr class="cart_item">
								<td class="product-name">
									<?php echo esc_html( $title ); ?>
									<strong class="product-quantity">&times;&nbsp;<?php echo esc_html( (string) $quantity ); ?></strong>
									<?php if ( $variant ) : ?>
										<dl class="variation">
											<dd><?php echo esc_html( $variant ); ?></dd>
										</dl>
									<?php endif; ?>
								</td>
								<td class="product-total">
									<span class="woocommerce-Price-amount amount">
										<?php echo esc_html( neverland_medusa_format_amount( $subtotal, $currency ) ); ?>
									</span>
								</td>
							</tr>
						<?php endforeach; ?>
					</tbody>

					<tfoot>
						<tr class="cart-subtotal">
							<th><?php esc_html_e( '小計', 'neverland-medusa' ); ?></th>
							<td>
								<span class="woocommerce-Price-amount amount">
									<?php echo esc_html( neverland_medusa_format_amount( $cart['item_subtotal'] ?? ( $cart['subtotal'] ?? null ), $currency ) ); ?>
								</span>
							</td>
						</tr>

						<tr class="woocommerce-shipping-totals shipping">
							<th><?php esc_html_e( '運送方式', 'neverland-medusa' ); ?></th>
							<td data-title="<?php esc_attr_e( '運送方式', 'neverland-medusa' ); ?>">
								<ul id="shipping_method" class="woocommerce-shipping-methods">
									<?php foreach ( $shipping_options as $index => $option ) : ?>
										<?php
										$option_id       = $option['id'] ?? '';
										$option_name     = $option['name'] ?? __( 'Shipping option', 'neverland-medusa' );
										$calculated      = $option['calculated_price'] ?? array();
										$option_amount   = $calculated['calculated_amount'] ?? null;
										$option_currency = $calculated['currency_code'] ?? $currency;
										$formatted_price = neverland_medusa_format_amount( $option_amount, $option_currency );
										$input_id        = 'shipping_method_0_' . sanitize_html_class( $option_id );
										$cvs_sub_type    = $option['metadata']['ecpay_logistics_sub_type'] ?? null;
										$cvs_map_url     = $cvs_sub_type ? ( $cvs_map_urls[ $cvs_sub_type ] ?? '' ) : '';
										$has_store       = $cvs_sub_type
											&& ! empty( $ecpay_cvs_selection )
											&& ( $ecpay_cvs_selection['logistics_sub_type'] ?? '' ) === $cvs_sub_type;
										// 這張表單「已選運送方式」在送出訂單前完全不會寫回購物車
										// （$cart['shipping_methods'] 這時候永遠是空陣列,實測確認過),
										// 唯一在頁面重新整理後還留得住的真實狀態是購物車 metadata 裡的
										// $ecpay_cvs_selection（門市選擇)。這裡原本寫死 checked(0,$index),
										// 不管客人選了什麼、也不管有沒有選過門市,每次重新整理永遠勾第一個
										// （郵局宅配)——客人選超商取貨、選完門市從綠界地圖頁導回來(一定會
										// 整頁重新載入)之後,畫面會悄悄跳回郵局宅配,只剩「取貨門市」那行字
										// 還留著,很容易沒發現就送出錯的運送方式。改成：如果這個選項就是
										// 已經選好門市的那個超商選項,就勾這個；否則只有在完全沒選過任何
										// 門市時,才照舊預設勾第一個。
										$is_checked      = $has_store || ( empty( $ecpay_cvs_selection ) && 0 === $index );
										?>
										<li>
											<input
												type="radio"
												name="shipping_option_id"
												data-index="<?php echo esc_attr( (string) $index ); ?>"
												id="<?php echo esc_attr( $input_id ); ?>"
												value="<?php echo esc_attr( $option_id ); ?>"
												class="shipping_method"
												<?php checked( true, $is_checked ); ?>
												required="required"
											/>
											<label for="<?php echo esc_attr( $input_id ); ?>">
												<?php echo esc_html( $option_name ); ?>
												<?php if ( $formatted_price ) : ?>
													:&nbsp;<span class="woocommerce-Price-amount amount"><?php echo esc_html( $formatted_price ); ?></span>
												<?php endif; ?>
											</label>

											<?php if ( $cvs_sub_type && $cvs_map_url ) : ?>
												<?php if ( $has_store ) : ?>
													<p class="nvmd-cvs-store">
														<?php
														echo esc_html(
															sprintf(
																/* translators: 1: store name or code, 2: store address */
																__( '取貨門市：%1$s（%2$s）', 'neverland-medusa' ),
																$ecpay_cvs_selection['store_name'] ?: $ecpay_cvs_selection['store_id'],
																$ecpay_cvs_selection['address'] ?? ''
															)
														);
														?>
														<a href="<?php echo esc_url( $cvs_map_url ); ?>"><?php esc_html_e( '重新選擇門市', 'neverland-medusa' ); ?></a>
													</p>
												<?php else : ?>
													<p class="nvmd-cvs-store nvmd-cvs-store--missing">
														<a class="button" href="<?php echo esc_url( $cvs_map_url ); ?>"><?php esc_html_e( '選擇取貨門市', 'neverland-medusa' ); ?></a>
													</p>
												<?php endif; ?>
											<?php endif; ?>
										</li>
									<?php endforeach; ?>
								</ul>
							</td>
						</tr>

						<?php if ( ! empty( $cart['discount_total'] ) ) : ?>
							<tr class="cart-discount-total">
								<th><?php esc_html_e( '折扣', 'neverland-medusa' ); ?></th>
								<td>
									&minus;<span class="woocommerce-Price-amount amount">
										<?php echo esc_html( neverland_medusa_format_amount( $cart['discount_total'], $currency ) ); ?>
									</span>
								</td>
							</tr>
						<?php endif; ?>

						<tr class="order-total">
							<th><?php esc_html_e( '總計', 'neverland-medusa' ); ?></th>
							<td>
								<strong>
									<span class="woocommerce-Price-amount amount">
										<?php echo esc_html( neverland_medusa_format_amount( $cart['total'] ?? null, $currency ) ); ?>
									</span>
								</strong>
							</td>
						</tr>
					</tfoot>
				</table>

				<?php
				/**
				 * 2026-09-11：折價券輸入放在「您的訂單」摘要區塊裡面、緊接在
				 * 總計下方、付款方式上方（使用者原話：「折價卷或是折扣碼輸入
				 * 想要在這一區不用在上面」，指的就是這個 `#order_review`
				 * 摘要區塊）。
				 *
				 * 這裡刻意不是獨立的 `<form>`——瀏覽器不支援表單巢狀，如果
				 * 折價券是獨立表單就只能放在 `<form name="checkout">`
				 * **外面**，而 `#order_review` 的兩欄浮動版面是佈景真正的
				 * WooCommerce CSS（`.woocommerce-checkout #order_review
				 * {float:right}`）在管，那條規則只認在同一個
				 * `<form class="woocommerce-checkout">` 裡面的元素，放在外面
				 * 就會被擠到版面最上方，不是使用者要的位置。改成跟「送出
				 * 訂單」共用同一個表單，用專屬的按鈕 name
				 * （`nvmd_apply_coupon`／`nvmd_remove_coupon`，按鈕的值就是
				 * 要移除的代碼，不用額外 hidden 欄位，跟
				 * `class-cart-controller.php` 既有的
				 * `nvmd_remove_line_item` 按鈕同一個手法）分辨這次送出是
				 * 套用折價券還是真正送出訂單，兩者共用同一個 CHECKOUT_ACTION
				 * 的 nonce（本來就只有一個表單，不需要另外驗證）——實際處理
				 * 邏輯在 `class-cart-controller.php` 的 `handle_checkout()`
				 * 最前面。
				 *
				 * 兩個按鈕都加了 `formnovalidate`——這是實測抓到的地雷：
				 * 帳單詳細資料那些欄位（姓名/電話/email/郵遞區號等）都是
				 * `required`，同一個表單裡任何 `type="submit"` 按鈕被按下都
				 * 會觸發瀏覽器對*整個表單*的必填檢查，不是只檢查跟這次按鈕
				 * 有關的欄位——沒有這個屬性，訪客/會員在還沒填完帳單資料時
				 * 按「使用折價券」會被瀏覽器原生驗證擋下，什麼都不會送出，
				 * 也不會有任何後端錯誤訊息（因為根本沒送到伺服器），只會看到
				 * 瀏覽器把游標跳去第一個空白必填欄位——這樣訪客會誤以為
				 * 「使用折價券」按鈕壞了。
				 */
				?>
				<div class="nvmd-order-review-coupon">
					<?php if ( ! empty( $cart['promotions'] ) ) : ?>
						<ul class="neverland-medusa-cart__coupons">
							<?php foreach ( $cart['promotions'] as $promotion ) : ?>
								<?php $applied_code = $promotion['code'] ?? ''; ?>
								<?php if ( '' === $applied_code ) { continue; } ?>
								<li>
									<?php
									echo esc_html(
										sprintf(
											/* translators: %s: applied coupon code */
											__( '已套用折價券：%s', 'neverland-medusa' ),
											$applied_code
										)
									);
									?>
									<button type="submit" formnovalidate="formnovalidate" class="neverland-medusa-cart__remove-coupon" name="nvmd_remove_coupon" value="<?php echo esc_attr( $applied_code ); ?>"><?php esc_html_e( '移除', 'neverland-medusa' ); ?></button>
								</li>
							<?php endforeach; ?>
						</ul>
					<?php endif; ?>

					<p class="form-row form-row-first">
						<label for="checkout_coupon_code" class="screen-reader-text"><?php esc_html_e( '折價券:', 'neverland-medusa' ); ?></label>
						<input type="text" name="coupon_code" class="input-text" id="checkout_coupon_code" placeholder="<?php esc_attr_e( '折價券', 'neverland-medusa' ); ?>" />
					</p>
					<p class="form-row form-row-last">
						<button type="submit" formnovalidate="formnovalidate" class="button" name="nvmd_apply_coupon" value="1"><?php esc_html_e( '使用折價券', 'neverland-medusa' ); ?></button>
					</p>
					<div class="clear"></div>
				</div>

				<div id="payment" class="woocommerce-checkout-payment">
					<?php $payment_methods = Neverland_Checkout_Fields::get_payment_methods(); ?>

					<ul class="wc_payment_methods payment_methods methods">
						<?php $method_index = 0; ?>
						<?php foreach ( $payment_methods as $method_id => $method ) : ?>
							<?php $input_id = 'payment_method_' . sanitize_html_class( $method_id ); ?>
							<li class="wc_payment_method payment_method_<?php echo esc_attr( $method_id ); ?>">
								<input
									id="<?php echo esc_attr( $input_id ); ?>"
									type="radio"
									class="input-radio"
									name="payment_method"
									value="<?php echo esc_attr( $method_id ); ?>"
									<?php checked( 0, $method_index ); ?>
									required="required"
									data-async="<?php echo esc_attr( ! empty( $method['async'] ) ? '1' : '0' ); ?>"
								/>
								<label for="<?php echo esc_attr( $input_id ); ?>">
									<?php echo esc_html( $method['title'] ); ?>
									<?php if ( ! empty( $method['icon'] ) ) : ?>
										<img
											src="<?php echo esc_url( $method['icon'] ); ?>"
											alt="<?php echo esc_attr( $method['title'] ); ?>"
											class="woocommerce-gateway-icon"
										/>
									<?php endif; ?>
								</label>

								<?php if ( ! empty( $method['description'] ) ) : ?>
									<div class="payment_box payment_method_<?php echo esc_attr( $method_id ); ?>"<?php echo 0 === $method_index ? '' : ' style="display:none;"'; ?>>
										<p><?php echo esc_html( $method['description'] ); ?></p>
									</div>
								<?php endif; ?>
							</li>
							<?php $method_index++; ?>
						<?php endforeach; ?>
					</ul>

					<div class="form-row place-order">
						<button
							type="submit"
							class="button alt"
							name="nvmd_place_order"
							id="place_order"
							value="<?php esc_attr_e( '送出訂單', 'neverland-medusa' ); ?>"
						>
							<?php esc_html_e( '送出訂單', 'neverland-medusa' ); ?>
						</button>
					</div>

					<p class="woocommerce-notice woocommerce-notice--info">
						<?php esc_html_e( '送出後將前往綠界（ECPay）付款頁面完成付款。目前使用綠界測試環境，不會實際扣款。', 'neverland-medusa' ); ?>
					</p>
				</div>
			</div>
		</form>

	<?php endif; ?>
</div>
