<?php
/**
 * Shared price-formatting helpers.
 *
 * Previously copy-pasted into product-grid.php, single-product.php,
 * single-product-widget.php, cart.php, checkout-form.php,
 * order-confirmation.php, and order-history.php (each behind its own
 * `function_exists()` guard, so only the first one loaded ever actually
 * ran). Consolidated here (Phase 4) since Task O's shared product-card
 * partial needed one definition it could reliably depend on regardless
 * of which top-level template happens to load first.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! function_exists( 'neverland_medusa_format_amount' ) ) {
	/**
	 * NT$-style formatting (no decimals, comma thousands) for Neverland's
	 * real storefront currency; generic "amount CODE" for anything else.
	 *
	 * @param float|int|null $amount
	 * @param string|null    $currency_code
	 * @return string|null
	 */
	function neverland_medusa_format_amount( $amount, $currency_code ) {
		if ( null === $amount ) {
			return null;
		}

		if ( 'twd' === strtolower( (string) $currency_code ) ) {
			return 'NT$' . number_format( (float) $amount, 0 );
		}

		$formatted = number_format( (float) $amount, 2 );

		return $currency_code ? $formatted . ' ' . strtoupper( $currency_code ) : $formatted;
	}
}

if ( ! function_exists( 'neverland_medusa_price_html' ) ) {
	/**
	 * Same formatting as neverland_medusa_format_amount(), but wrapped in
	 * WooCommerce's own `.woocommerce-Price-amount` markup so it inherits
	 * WooCommerce's real (already-loaded) price styling on the cart page
	 * instead of rendering as plain text. Returns an HTML string — callers
	 * must `echo` it directly, not pass it through esc_html().
	 *
	 * @param float|int|null $amount
	 * @param string|null    $currency_code
	 * @return string|null
	 */
	function neverland_medusa_price_html( $amount, $currency_code ) {
		if ( null === $amount ) {
			return null;
		}

		$is_twd    = 'twd' === strtolower( (string) $currency_code );
		$symbol    = $is_twd ? 'NT$' : '';
		$formatted = $is_twd
			? number_format( (float) $amount, 0 )
			: number_format( (float) $amount, 2 ) . ( $currency_code ? ' ' . strtoupper( $currency_code ) : '' );

		return sprintf(
			'<span class="woocommerce-Price-amount amount"><bdi>%s%s</bdi></span>',
			$symbol ? '<span class="woocommerce-Price-currencySymbol">' . esc_html( $symbol ) . '</span>' : '',
			esc_html( $formatted )
		);
	}
}

if ( ! function_exists( 'neverland_medusa_enqueue_oceanwp_styles' ) ) {
	/**
	 * Enqueue the Phase 7 independent OceanWP-styled CSS layer
	 * (assets/css/medusa-oceanwp-{archive,single,responsive}.css). These
	 * own their values outright (copied from OceanWP's real WooCommerce
	 * CSS — see the file docblocks) rather than depending on OceanWP
	 * loading `.woocommerce`-scoped CSS for us, which only happens when
	 * `OCEANWP_WOOCOMMERCE_ACTIVE` is true — verified false on this
	 * sandbox with WooCommerce deactivated.
	 *
	 * Called from every render path that outputs product-card markup
	 * (grid widget, single-product widget, search results, the Phase 1
	 * fallback shortcode) — including the cart page's "您可能對此有興趣"
	 * cross-sell block (2026-08-17), which reuses the same
	 * templates/partials/product-card.php partial.
	 */
	function neverland_medusa_enqueue_oceanwp_styles() {
		wp_enqueue_style(
			'neverland-medusa-oceanwp-archive',
			NEVERLAND_MEDUSA_URL . 'assets/css/medusa-oceanwp-archive.css',
			array(),
			(string) filemtime( NEVERLAND_MEDUSA_PATH . 'assets/css/medusa-oceanwp-archive.css' )
		);
		wp_enqueue_style(
			'neverland-medusa-oceanwp-single',
			NEVERLAND_MEDUSA_URL . 'assets/css/medusa-oceanwp-single.css',
			array(),
			NEVERLAND_MEDUSA_VERSION
		);
		wp_enqueue_style(
			'neverland-medusa-oceanwp-responsive',
			NEVERLAND_MEDUSA_URL . 'assets/css/medusa-oceanwp-responsive.css',
			array( 'neverland-medusa-oceanwp-archive', 'neverland-medusa-oceanwp-single' ),
			(string) filemtime( NEVERLAND_MEDUSA_PATH . 'assets/css/medusa-oceanwp-responsive.css' )
		);

		// Quick View's modal shell (backdrop, centering, close button, fade-in
		// transition) borrows OceanWP's own CSS wholesale — see
		// includes/class-quick-view.php's docblock for why only the shell is
		// borrowed and not the inner content styling.
		wp_enqueue_style(
			'neverland-medusa-quick-view-shell',
			get_template_directory_uri() . '/assets/css/woo/woo-quick-view.min.css',
			array(),
			NEVERLAND_MEDUSA_VERSION
		);

		// Our own content-specific overrides (modal padding, dot-pagination
		// gallery) — enqueued after the shell so it can rely on plain
		// selector order, not just specificity, to win where it needs to.
		wp_enqueue_style(
			'neverland-medusa-quick-view-content',
			NEVERLAND_MEDUSA_URL . 'assets/css/quick-view.css',
			array( 'neverland-medusa-quick-view-shell', 'neverland-medusa-oceanwp-single' ),
			NEVERLAND_MEDUSA_VERSION
		);

		// Quick View's injected content reuses templates/single-product-widget.php
		// (see class-quick-view.php), so it needs this file's variant-swap/
		// gallery-thumbnail/tabs JS too — but this shared helper runs on
		// pages (grid/search/related-products) that don't otherwise load it.
		wp_enqueue_script(
			'neverland-medusa-single-product',
			NEVERLAND_MEDUSA_URL . 'assets/js/single-product.js',
			array(),
			NEVERLAND_MEDUSA_VERSION,
			true
		);

		wp_enqueue_script(
			'neverland-medusa-quick-view',
			NEVERLAND_MEDUSA_URL . 'assets/js/quick-view.js',
			array( 'neverland-medusa-single-product' ),
			NEVERLAND_MEDUSA_VERSION,
			true
		);
		wp_localize_script(
			'neverland-medusa-quick-view',
			'nvmdQuickView',
			array(
				'ajaxUrl' => admin_url( 'admin-ajax.php' ),
				'nonce'   => wp_create_nonce( Neverland_Medusa_Quick_View::NONCE_ACTION ),
			)
		);
	}
}

if ( ! function_exists( 'neverland_medusa_enqueue_oceanwp_header_compat' ) ) {
	/**
	 * Keep OceanWP's site header visually identical after WooCommerce is off.
	 * This is intentionally global: the same primary/mobile header is shared by
	 * product, category, Elementor content, cart and account pages.
	 */
	function neverland_medusa_enqueue_oceanwp_header_compat() {
		if ( is_admin() || ! function_exists( 'oceanwp_header_style' ) || class_exists( 'WooCommerce' ) ) {
			return;
		}

		wp_enqueue_style(
			'neverland-medusa-oceanwp-header-compat',
			NEVERLAND_MEDUSA_URL . 'assets/css/oceanwp-header-compat.css',
			array(),
			(string) filemtime( NEVERLAND_MEDUSA_PATH . 'assets/css/oceanwp-header-compat.css' )
		);
	}
	add_action( 'wp_enqueue_scripts', 'neverland_medusa_enqueue_oceanwp_header_compat', 30 );
}

if ( ! function_exists( 'neverland_medusa_format_price' ) ) {
	/**
	 * Defensively pull a display price out of a Medusa v2 variant.
	 *
	 * Medusa v2 nests the calculated price at:
	 * $variant['calculated_price']['calculated_amount'] (major currency unit)
	 * $variant['calculated_price']['currency_code']
	 *
	 * @param array $variant
	 * @return string|null Formatted price string, or null if unavailable.
	 */
	function neverland_medusa_format_price( $variant ) {
		if ( empty( $variant['calculated_price'] ) || ! is_array( $variant['calculated_price'] ) ) {
			return null;
		}

		$price    = $variant['calculated_price'];
		$amount   = $price['calculated_amount'] ?? $price['amount'] ?? null;
		$currency = $price['currency_code'] ?? null;

		return neverland_medusa_format_amount( $amount, $currency );
	}
}

if ( ! function_exists( 'neverland_medusa_is_variant_sold_out' ) ) {
	/**
	 * 已售完判斷政策（跟使用者確認過）：**庫存數字抓不到，或確定是 0，
	 * 通通當作已售完**。
	 *
	 * Medusa Store API 對「沒有開庫存追蹤」（`manage_inventory=false`）
	 * 的規格，`inventory_quantity` 這個鍵整個不會出現在回應裡——不是
	 * 0，是完全沒有這個欄位（已用真實 staging 環境驗證過，見
	 * class-medusa-client.php::get_products() 的說明）。這正好對應到
	 * 「找不到庫存資料」的情況，用 `array_key_exists()` 而不是
	 * `empty()`／`isset()`，才能跟「有追蹤、但數字剛好是 0」的正常情況
	 * 用同一個 `null` 判斷式分開處理——雖然這裡兩種情況最後都當已售完，
	 * 但用 `array_key_exists` 是為了語意清楚，不是巧合。
	 *
	 * @param array $variant
	 * @return bool
	 */
	function neverland_medusa_is_variant_sold_out( array $variant ): bool {
		if ( ! array_key_exists( 'inventory_quantity', $variant ) ) {
			return true; // 沒開庫存追蹤——找不到庫存資料，當作已售完。
		}

		$quantity = $variant['inventory_quantity'];

		return null === $quantity || (float) $quantity <= 0;
	}
}

if ( ! function_exists( 'neverland_medusa_is_product_sold_out' ) ) {
	/**
	 * 一個商品要所有規格都已售完，整張商品卡片才算已售完——只要還有一個
	 * 規格買得到，就該讓客人點進商品頁自己選規格，而不是整張卡片被鎖住。
	 *
	 * @param array $product
	 * @return bool
	 */
	function neverland_medusa_is_product_sold_out( array $product ): bool {
		$variants = $product['variants'] ?? array();

		if ( ! $variants ) {
			return true; // 沒有任何規格，沒有東西可以賣。
		}

		foreach ( $variants as $variant ) {
			if ( ! neverland_medusa_is_variant_sold_out( $variant ) ) {
				return false;
			}
		}

		return true;
	}
}

if ( ! function_exists( 'neverland_medusa_build_variant_map' ) ) {
	/**
	 * Build the stable option-value lookup shared by the composite product
	 * template and the independent Elementor purchase-controls widget.
	 */
	function neverland_medusa_build_variant_map( array $product ) {
		$map = array();

		foreach ( $product['variants'] ?? array() as $variant ) {
			if ( empty( $variant['id'] ) ) {
				continue;
			}

			$value_ids = array();
			foreach ( $variant['options'] ?? array() as $option_value ) {
				if ( ! empty( $option_value['id'] ) ) {
					$value_ids[] = $option_value['id'];
				}
			}
			sort( $value_ids );

			$map[ implode( '|', $value_ids ) ] = array(
				'id'       => $variant['id'],
				'price'    => neverland_medusa_format_price( $variant ),
				'sold_out' => neverland_medusa_is_variant_sold_out( $variant ),
			);
		}

		return $map;
	}
}

if ( ! function_exists( 'neverland_medusa_log' ) ) {
	/**
	 * 記錄橋接過程中「不該擋下顧客、但事後要查得到」的問題。
	 *
	 * 典型用途：結帳 metadata（Line ID、訂單備註）寫入失敗。訂單本身
	 * 比這些附加資料重要，所以不中斷結帳，但如果完全不留記錄，客服
	 * 拿不到 Line ID 時會無從查起。
	 *
	 * 只在 WP_DEBUG 開啟時寫入，避免正式站的 log 被灌爆。
	 *
	 * @param string $message
	 * @return void
	 */
	function neverland_medusa_log( $message ) {
		if ( ! defined( 'WP_DEBUG' ) || ! WP_DEBUG ) {
			return;
		}

		error_log( '[neverland-medusa] ' . $message ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- 刻意的偵錯記錄，已由 WP_DEBUG 把關。
	}
}

/** Translate upstream member failures before exposing them to shoppers. */
function neverland_medusa_member_notice_message( $message ) {
 $message = (string) $message;
 if ( preg_match( '/identity with email already exists|email.*already.*(?:exists|registered)/i', $message ) ) {
  return '此 Email 已註冊，請直接登入或重設密碼。';
 }
 if ( preg_match( '/HTTP|server returned|exception|SQLSTATE|stack trace|fetch failed|unauthorized|invalid.*token/i', $message ) || ! preg_match( '/[\x{4e00}-\x{9fff}]/u', $message ) ) {
  return '目前無法完成操作，請稍後再試。若已有帳號，請直接登入或重設密碼。';
 }
 return $message;
}

// Keep raw upstream errors out of the redirect URL as well as the page.
add_filter( 'wp_redirect', function ( $location ) {
 $query = wp_parse_url( $location, PHP_URL_QUERY );
 if ( ! $query ) return $location;
 parse_str( $query, $args );
 if ( isset( $args['nvmd_member_notice'] ) && 'logged_in' === $args['nvmd_member_notice'] ) {
  return home_url( '/' );
 }
 if ( isset( $args['nvmd_member_notice'], $args['nvmd_member_msg'] ) && 'error' === $args['nvmd_member_notice'] && is_string( $args['nvmd_member_msg'] ) ) {
  $location = add_query_arg( 'nvmd_member_msg', neverland_medusa_member_notice_message( $args['nvmd_member_msg'] ), $location );
 }
 return $location;
} );

/** Read-only, uncached session-aware member menu. No tokens leave the server. */
function neverland_medusa_render_member_panel() {
 nocache_headers();
 $session = new Neverland_Medusa_Member_Session();
 $token = $session->get_token();
 $account_url = home_url( '/my-account/' );
 ob_start();
 if ( $token ) {
  echo '<p class="nvmd-member-intro">歡迎回到 Neverland。您已登入，可查看訂單與管理會員資料。</p>';
  echo '<nav class="nvmd-member-links" aria-label="會員快捷連結"><a href="' . esc_url( $account_url ) . '">我的訂單 ↗</a><a href="' . esc_url( $account_url . '#nvmd-profile' ) . '">個人資料 ↗</a></nav>';
  echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" class="nvmd-member-logout">';
  echo '<input type="hidden" name="action" value="' . esc_attr( Neverland_Medusa_Member_Controller::LOGOUT_ACTION ) . '">';
  echo '<input type="hidden" name="redirect_to" value="' . esc_url( home_url( '/' ) ) . '">';
  wp_nonce_field( Neverland_Medusa_Member_Controller::LOGOUT_ACTION, Neverland_Medusa_Member_Controller::NONCE_FIELD );
  echo '<button type="submit">登出</button></form>';
 } else {
  $redirect_to = home_url( '/' );
  // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only display of a notice already sanitized by the wp_redirect filter below; no state change here.
  $notice = isset( $_GET['notice'] ) ? sanitize_key( wp_unslash( $_GET['notice'] ) ) : '';
  // phpcs:ignore WordPress.Security.NonceVerification.Recommended
  $notice_msg = isset( $_GET['msg'] ) ? sanitize_text_field( wp_unslash( $_GET['msg'] ) ) : '';
  include NEVERLAND_MEDUSA_PATH . 'templates/partials/login-popup.php';
 }
 wp_send_json_success( array( 'html' => ob_get_clean(), 'logged_in' => (bool) $token ) );
}
add_action( 'wp_ajax_nvmd_member_panel', 'neverland_medusa_render_member_panel' );
add_action( 'wp_ajax_nopriv_nvmd_member_panel', 'neverland_medusa_render_member_panel' );
add_action( 'template_redirect', function () {
 if ( isset( $_COOKIE['nvmd_member_session'] ) || is_page( 'my-account' ) ) {
  if ( ! defined( 'DONOTCACHEPAGE' ) ) define( 'DONOTCACHEPAGE', true );
  nocache_headers();
 }
}, 0 );
