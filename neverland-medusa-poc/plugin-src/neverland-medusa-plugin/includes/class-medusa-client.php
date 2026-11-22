<?php
/**
 * Thin HTTP client for the Medusa v2 Store API.
 *
 * Phase 1 added read-only GET helpers (products, regions). Phase 2 adds the
 * write side of the Store API: cart creation, line items, customer/shipping
 * info, payment collections/sessions, and cart completion, so a visitor can
 * complete an end-to-end checkout that creates a real Medusa order. Phase 3
 * adds a product-categories GET helper, used by the Elementor "Medusa
 * Product Grid" widget's category filter control.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Medusa_Client {

	/**
	 * Prefix used for all transients created by this plugin, so they can be
	 * bulk-flushed from the settings page.
	 */
	const CACHE_PREFIX = 'nvmd_';

	/**
	 * 2026-09-16：新增。存放每一個目前有效的快取 key,讓 flush_cache()
	 * 可以真的用 delete_transient() 一個一個刪——見 flush_cache() 的
	 * docblock，這裡查到的真正原因是本站已經啟用 Redis Cache 這個物件
	 * 快取外掛,一旦有物件快取，`get_transient()`/`set_transient()` 會
	 * 整個改走 Redis，不會寫進 `wp_options`，原本 flush_cache() 直接下
	 * SQL `DELETE FROM wp_options` 對 Redis 裡的資料完全無效（刪 0 筆,
	 * 不會報錯,看起來像正常執行完畢),導致 webhook 觸發的清快取形同虛設,
	 * 商品格線／單品頁兩邊各自快取、各自等 TTL 到期，才會出現同一個商品
	 * 兩個頁面顯示不同庫存狀態的情況。用一個上限筆數的陣列（FIFO,超過
	 * 上限就丟掉最舊的),不追求記錄每一個曾經出現過的 key，只求覆蓋率
	 * 夠高——這裡的快取 key 主要來自固定的幾種頁面模板（商品格線、單品頁、
	 * 分類頁)乘以少量商品/分類組合，不是使用者可任意產生的無界輸入。
	 */
	const CACHE_KEY_REGISTRY_OPTION = 'nvmd_cache_key_registry';
	const CACHE_KEY_REGISTRY_LIMIT  = 500;

	/** @var string */
	protected $base_url;

	/** @var string */
	protected $publishable_key;

	/** @var int */
	protected $cache_ttl;

	public function __construct() {
		$settings = get_option( 'neverland_medusa_settings', array() );
		// Runtime variables are the safe deployment default: staging and
		// production can point at their own Medusa service without storing a
		// connection secret in the WordPress database. The admin settings page
		// still intentionally wins when an administrator explicitly overrides
		// either value.
		$environment_base_url        = getenv( 'MEDUSA_BASE_URL' );
		$environment_publishable_key = getenv( 'MEDUSA_PUBLISHABLE_KEY' );

		$this->base_url = ! empty( $settings['base_url'] )
			? untrailingslashit( $settings['base_url'] )
			: ( $environment_base_url ? untrailingslashit( $environment_base_url ) : 'http://host.docker.internal:9000' );

		$this->publishable_key = ! empty( $settings['publishable_key'] )
			? $settings['publishable_key']
			: ( $environment_publishable_key ? $environment_publishable_key : '' );

		$this->cache_ttl = isset( $settings['cache_ttl'] ) && '' !== $settings['cache_ttl']
			? (int) $settings['cache_ttl']
			: 300;
	}

	/**
	 * Fetch a list of products from the Medusa Store API.
	 *
	 * @param array $args Optional query args (e.g. ['limit' => 8]).
	 * @return array Decoded response, or ['error' => true, 'message' => ...] on failure.
	 */
	public function get_products( array $args = array() ) {
		$defaults = array(
			'limit' => 4,
			// Newest-first by default, so a product just added in the Medusa
			// admin appears at the front of every grid immediately (subject
			// to the plugin's transient cache TTL), instead of being sorted
			// to the end and potentially cut off by the widget's limit.
			'order'  => '-created_at',
			// Store API 預設不會回傳 inventory_quantity（已用真實 staging
			// 環境驗證過：省略這個 `fields` 覆蓋時，variant 物件裡完全沒有
			// 這個鍵，不是 0，是整個欄位不存在）。商品格子跟搜尋結果都要
			// 靠這個欄位判斷已售完，所以放進預設值，個別呼叫端若自己蓋掉
			// `fields`（例如 get_product_by_handle()/相關商品/分類計數）
			// 要自己決定要不要保留這個欄位。
			'fields' => '+variants.inventory_quantity',
		);
		$args = wp_parse_args( $args, $defaults );

		$region_id = $this->get_default_region_id();
		if ( $region_id ) {
			$args['region_id'] = $region_id;
		}

		return $this->request( '/store/products', $args );
	}

	/**
	 * Convenience wrapper: fetch a single product by its handle (slug).
	 *
	 * @param string $handle
	 * @return array|null Product array, or null if not found / on error.
	 */
	public function get_product_by_handle( string $handle ) {
		// Existing WooCommerce URLs can contain Chinese punctuation or an old
		// transliteration that does not match Medusa's normalized handle (for
		// example `《neverland》jersey` → `neverland-jersey`). The migration
		// stores that finite legacy mapping in WordPress so old bookmarks and
		// indexed URLs render the same reusable Medusa product template.
		$legacy_handles = get_option( 'neverland_medusa_legacy_product_handles', array() );
		if ( is_array( $legacy_handles ) && ! empty( $legacy_handles[ $handle ] ) ) {
			$handle = sanitize_title( $legacy_handles[ $handle ] );
		}

		$result = $this->get_products(
			array(
				'handle' => $handle,
				'limit'  => 1,
				// Store API omits metadata and the images gallery from its
				// default field set. The reusable Elementor template uses
				// metadata for migrated rich product content (size tables,
				// headings, care notes) and images for the single-product
				// thumbnail strip (Neverland_Medusa_Product_Gallery_Widget /
				// templates/single-product-widget.php both already loop over
				// $product['images'] correctly — they just never received
				// more than the single `thumbnail` fallback because this
				// call never asked for the gallery). `*images` mirrors the
				// already-working `*categories` expansion below, additive
				// alongside the default product/variant fields.
				'fields' => '+metadata,*categories,*images,+variants.inventory_quantity',
			)
		);

		if ( ! empty( $result['error'] ) ) {
			return $result;
		}

		if ( ! empty( $result['products'] ) && is_array( $result['products'] ) ) {
			return $result['products'][0];
		}

		return null;
	}

	/**
	 * Phase 4 (Task P — "相關商品" / related products on the single-product
	 * page). Medusa has no built-in "related products" concept, so this
	 * approximates WooCommerce's version of it: other products sharing a
	 * category with the given product, excluding the product itself.
	 *
	 * A separate lightweight request for the product's categories (rather
	 * than adding `*categories` to get_product_by_handle()'s default
	 * fields) — Medusa's `fields` param replaces the default field set
	 * entirely, so widening it there risks silently dropping the
	 * `options`/`variants` data the single-product widget's variant
	 * selector already depends on.
	 *
	 * @param string $product_id
	 * @param int    $limit
	 * @return array Plain product array (possibly empty), never an error
	 *               shape — a related-products section failing shouldn't
	 *               break the rest of the page, so failures degrade to "no
	 *               related products" rather than surfacing an error.
	 */
	public function get_related_products( string $product_id, int $limit = 4 ): array {
		$detail = $this->request(
			"/store/products/{$product_id}",
			array( 'fields' => 'id,*categories' )
		);

		$categories = $detail['product']['categories'] ?? array();
		if ( ! empty( $detail['error'] ) || empty( $categories ) ) {
			return array();
		}

		// Prefer a more specific category over the broad brand-wide
		// "Neverland" catch-all, when the product has more than one —
		// same reasoning as the category dedup issue noted in the
		// migration guide (TOP vs NL-Top vs Neverland all overlapping).
		$category_id = null;
		foreach ( $categories as $category ) {
			if ( 'neverland' !== strtolower( $category['handle'] ?? '' ) ) {
				$category_id = $category['id'];
				break;
			}
		}
		if ( ! $category_id ) {
			$category_id = $categories[0]['id'];
		}

		$result = $this->get_products(
			array(
				'category_id' => $category_id,
				'limit'       => $limit + 1, // +1 headroom to exclude self below.
			)
		);

		if ( ! empty( $result['error'] ) || empty( $result['products'] ) ) {
			return array();
		}

		$related = array_values(
			array_filter(
				$result['products'],
				static function ( $product ) use ( $product_id ) {
					return ( $product['id'] ?? null ) !== $product_id;
				}
			)
		);

		return array_slice( $related, 0, $limit );
	}

	/**
	 * Fetch the list of product categories from the Medusa Store API, e.g.
	 * to populate the Elementor "Category" filter control on the product
	 * grid widget (Phase 3). Cached the same way as get_products().
	 *
	 * @param array $args Optional query args (e.g. ['limit' => 100]).
	 * @return array ['product_categories' => [...]] on success, or an ['error' => true, ...] shape.
	 */
	public function get_categories( array $args = array() ) {
		$defaults = array(
			'limit' => 100,
		);
		$args = wp_parse_args( $args, $defaults );

		return $this->request( '/store/product-categories', $args );
	}

	/**
	 * Return the number of Medusa products assigned to each category.
	 *
	 * Medusa's category endpoint deliberately does not expose a product total.
	 * Fetch the small product catalogue once (with category relations only) and
	 * calculate those totals here, rather than making one Store API request per
	 * sidebar row.  The normal Store API transient cache applies to every page
	 * of this query, so a cached storefront render adds no API traffic.
	 *
	 * @return array<string,int> Map of Medusa category ID to visible product count.
	 */
	public function get_category_product_counts(): array {
		$counts = array();
		$limit  = 100;
		$offset = 0;

		// Paginate so the sidebar remains accurate after the catalogue grows
		// beyond Medusa's standard maximum page size.
		for ( $page = 0; $page < 50; $page++ ) {
			$result = $this->get_products(
				array(
					'limit'  => $limit,
					'offset' => $offset,
					'fields' => 'id,*categories',
				)
			);

			if ( ! empty( $result['error'] ) || empty( $result['products'] ) || ! is_array( $result['products'] ) ) {
				break;
			}

			foreach ( $result['products'] as $product ) {
				foreach ( $product['categories'] ?? array() as $category ) {
					$category_id = $category['id'] ?? '';
					if ( $category_id ) {
						$counts[ $category_id ] = ( $counts[ $category_id ] ?? 0 ) + 1;
					}
				}
			}

			$received = count( $result['products'] );
			$offset  += $received;
			if ( $received < $limit || $offset >= (int) ( $result['count'] ?? 0 ) ) {
				break;
			}
		}

		return $counts;
	}

	/**
	 * Deletes every transient this plugin has ever created (matched by
	 * CACHE_PREFIX). Shared by the settings page's manual "flush cache now"
	 * button and includes/class-cache-flush-endpoint.php's webhook receiver,
	 * so there is exactly one place that knows the transient naming scheme.
	 *
	 * 2026-09-16：改用 CACHE_KEY_REGISTRY_OPTION 追蹤到的 key 逐一呼叫
	 * `delete_transient()`，不再只靠下面這段直接 SQL 刪 `wp_options`。
	 * 原因：直接下 SQL 只在「沒有物件快取外掛」時有效——這個站台已經裝了
	 * Redis Cache,一旦有物件快取,`get_transient()`/`set_transient()`
	 * 完全改走 Redis，不會寫進 `wp_options`，原本這段 SQL 因此變成刪 0
	 * 筆、悄悄地什麼都沒清到（不會報任何錯,難以察覺),造成商品格線／單品頁
	 * 各自快取、各自等 TTL 到期，同一商品在不同頁面顯示不同庫存狀態。
	 * `delete_transient()` 是官方 API，會正確地打到當下實際在用的儲存後端
	 * （不管是 wp_options 還是 Redis),所以改用它才能真的清乾淨。
	 *
	 * 下面這段直接 SQL 掃描保留下來，當作「沒有啟用物件快取」環境的保險
	 * （這種環境下 transient 真的存在 wp_options,直接刪也無妨,也能連帶清掉
	 * 任何漏掉沒被追蹤到的舊 key)，兩者疊加,不是互斥的替代方案。
	 */
	public static function flush_cache() {
		$tracked_keys = get_option( self::CACHE_KEY_REGISTRY_OPTION, array() );

		if ( is_array( $tracked_keys ) ) {
			foreach ( $tracked_keys as $cache_key ) {
				delete_transient( $cache_key );
			}
		}

		delete_option( self::CACHE_KEY_REGISTRY_OPTION );

		global $wpdb;

		$like_transient         = $wpdb->esc_like( '_transient_' . self::CACHE_PREFIX ) . '%';
		$like_transient_timeout = $wpdb->esc_like( '_transient_timeout_' . self::CACHE_PREFIX ) . '%';

		$wpdb->query(
			$wpdb->prepare(
				"DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s",
				$like_transient,
				$like_transient_timeout
			)
		);
	}

	/**
	 * Records a cache key into the registry flush_cache() reads, so a
	 * webhook-triggered flush can reach transients that an object-cache
	 * plugin (e.g. Redis Cache) has moved out of `wp_options` entirely.
	 * Capped at CACHE_KEY_REGISTRY_LIMIT, dropping the oldest entries first
	 * (FIFO) — this doesn't need to remember every key ever seen, just keep
	 * coverage high; see the CACHE_KEY_REGISTRY_OPTION docblock above for
	 * why an unbounded registry isn't a real risk here.
	 *
	 * @param string $cache_key
	 */
	private static function track_cache_key( string $cache_key ) {
		$tracked = get_option( self::CACHE_KEY_REGISTRY_OPTION, array() );

		if ( ! is_array( $tracked ) ) {
			$tracked = array();
		}

		if ( in_array( $cache_key, $tracked, true ) ) {
			return;
		}

		$tracked[] = $cache_key;

		if ( count( $tracked ) > self::CACHE_KEY_REGISTRY_LIMIT ) {
			$tracked = array_slice( $tracked, -self::CACHE_KEY_REGISTRY_LIMIT );
		}

		update_option( self::CACHE_KEY_REGISTRY_OPTION, $tracked, false );
	}

	/**
	 * Fetch (and cache for 1 hour) the id of the store's default region.
	 * Medusa v2 requires a region_id to calculate prices on /store/products,
	 * and the cart controller reuses this same cached id to create carts.
	 *
	 * Prefers a TWD-currency region (Neverland's real storefront currency)
	 * over whichever region happens to be listed first — the Medusa demo
	 * seed data ships an EUR region, and a Taiwan/TWD region was added
	 * later (Phase 3 order-migration work); without this preference the
	 * storefront would keep showing EUR-labeled prices.
	 *
	 * @return string|null
	 */
	public function get_default_region_id() {
		$cache_key = self::CACHE_PREFIX . 'default_region_id';
		$cached    = get_transient( $cache_key );

		if ( false !== $cached ) {
			return $cached ?: null;
		}

		$result = $this->request( '/store/regions', array(), false );

		$region_id = null;
		if ( empty( $result['error'] ) && ! empty( $result['regions'] ) ) {
			foreach ( $result['regions'] as $region ) {
				if ( 'twd' === ( $region['currency_code'] ?? '' ) ) {
					$region_id = $region['id'];
					break;
				}
			}
			if ( ! $region_id ) {
				$region_id = $result['regions'][0]['id'] ?? null;
			}
		}

		// Cache even a null result briefly-ish by caching empty string, so we
		// don't hammer the API if regions are temporarily unavailable.
		set_transient( $cache_key, $region_id ? $region_id : '', HOUR_IN_SECONDS );
		self::track_cache_key( $cache_key );

		return $region_id;
	}

	/**
	 * Perform a cached GET request against the Medusa Store API.
	 *
	 * @param string $path      API path, e.g. '/store/products'.
	 * @param array  $args      Query string args.
	 * @param bool   $use_cache Whether to use the transient cache.
	 * @return array Decoded JSON body as an array, or an ['error' => true, ...] shape.
	 */
	private function request( string $path, array $args = array(), bool $use_cache = true ) {
		$url = add_query_arg( $args, $this->base_url . $path );

		$cache_key = self::CACHE_PREFIX . md5( $url );

		if ( $use_cache ) {
			$cached = get_transient( $cache_key );
			if ( false !== $cached ) {
				return $cached;
			}
		}

		$response = wp_remote_get(
			$url,
			array(
				'timeout' => 8,
				'headers' => array(
					'x-publishable-api-key' => $this->publishable_key,
					'Accept'                => 'application/json',
				),
			)
		);

		if ( is_wp_error( $response ) ) {
			return array(
				'error'   => true,
				'message' => $response->get_error_message(),
			);
		}

		$code = wp_remote_retrieve_response_code( $response );
		$body = wp_remote_retrieve_body( $response );

		if ( $code < 200 || $code >= 300 ) {
			return $this->build_error_response( $code, $body );
		}

		$decoded = json_decode( $body, true );

		if ( null === $decoded && JSON_ERROR_NONE !== json_last_error() ) {
			return array(
				'error'   => true,
				'message' => __( 'Could not decode API response as JSON.', 'neverland-medusa' ),
			);
		}

		if ( $use_cache ) {
			set_transient( $cache_key, $decoded, $this->cache_ttl );
			self::track_cache_key( $cache_key );
		}

		return $decoded;
	}

	/**
	 * Perform a JSON POST request against the Medusa Store API. Used for
	 * every write operation in the cart/checkout flow (Phase 2). Never
	 * cached, since these are state-changing calls.
	 *
	 * @param string $path API path, e.g. '/store/carts'.
	 * @param array  $body Request body, will be JSON-encoded.
	 * @return array Decoded JSON body as an array, or an ['error' => true, ...] shape.
	 */
	private function post( string $path, array $body = array() ) {
		$url = $this->base_url . $path;

		$response = wp_remote_post(
			$url,
			array(
				'timeout' => 10,
				'headers' => array(
					'x-publishable-api-key' => $this->publishable_key,
					'Content-Type'          => 'application/json',
					'Accept'                => 'application/json',
				),
				'body'    => wp_json_encode( $body ),
			)
		);

		if ( is_wp_error( $response ) ) {
			return array(
				'error'   => true,
				'message' => $response->get_error_message(),
			);
		}

		$code         = wp_remote_retrieve_response_code( $response );
		$response_body = wp_remote_retrieve_body( $response );

		if ( $code < 200 || $code >= 300 ) {
			return $this->build_error_response( $code, $response_body );
		}

		$decoded = json_decode( $response_body, true );

		if ( null === $decoded && JSON_ERROR_NONE !== json_last_error() ) {
			return array(
				'error'   => true,
				'message' => __( 'Could not decode API response as JSON.', 'neverland-medusa' ),
			);
		}

		return $decoded;
	}

	/**
	 * @param string $path
	 * @param array  $body 大部分 DELETE 端點不需要 body（例如
	 *               remove_line_item()），但 promotions 端點的 DELETE 要求
	 *               body 帶 `{"promo_codes": [...]}` 才知道要拿掉哪一組代碼
	 *               ——已用真實 staging 環境驗證過這個端點確實吃 DELETE + body。
	 * @return array 對於刪除 line item，Medusa 回傳的形狀是
	 *               `['id' => ..., 'object' => 'line-item', 'deleted' => true,
	 *               'parent' => [...cart...]]`——**不是** `['cart' => ...]`，
	 *               已用真實 staging 環境對照過（見 remove_line_item() 的呼叫端
	 *               怎麼讀 'parent'）。呼叫端不要假設是 'cart' 鍵。促銷碼的
	 *               DELETE 則回一般的 `['cart' => ...]` 形狀，兩者不一樣。
	 */
	private function delete( string $path, array $body = array() ) {
		$url = $this->base_url . $path;

		$args = array(
			'method'  => 'DELETE',
			'timeout' => 10,
			'headers' => array(
				'x-publishable-api-key' => $this->publishable_key,
				'Accept'                => 'application/json',
			),
		);

		if ( $body ) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode( $body );
		}

		$response = wp_remote_request( $url, $args );

		if ( is_wp_error( $response ) ) {
			return array(
				'error'   => true,
				'message' => $response->get_error_message(),
			);
		}

		$code          = wp_remote_retrieve_response_code( $response );
		$response_body = wp_remote_retrieve_body( $response );

		if ( $code < 200 || $code >= 300 ) {
			return $this->build_error_response( $code, $response_body );
		}

		$decoded = json_decode( $response_body, true );

		if ( null === $decoded && JSON_ERROR_NONE !== json_last_error() ) {
			return array(
				'error'   => true,
				'message' => __( 'Could not decode API response as JSON.', 'neverland-medusa' ),
			);
		}

		return $decoded;
	}

	/**
	 * Build a consistent ['error' => true, ...] shape from a non-2xx HTTP
	 * response, surfacing Medusa's own JSON error message (usually
	 * {"type": "...", "message": "..."}) instead of a generic failure, so
	 * the cart/checkout UI can show the visitor something useful (e.g.
	 * "Shipping Options are invalid for cart.").
	 *
	 * @param int    $code HTTP status code.
	 * @param string $body Raw response body.
	 * @return array
	 */
	private function build_error_response( int $code, string $body ) {
		$decoded_body   = json_decode( $body, true );
		$medusa_message = ( is_array( $decoded_body ) && ! empty( $decoded_body['message'] ) )
			? $decoded_body['message']
			: wp_strip_all_tags( substr( $body, 0, 200 ) );

		return array(
			'error'   => true,
			'code'    => $code,
			'message' => sprintf(
				/* translators: 1: HTTP status code, 2: error message from the Medusa API */
				__( 'Server returned HTTP %1$d: %2$s', 'neverland-medusa' ),
				$code,
				$medusa_message
			),
		);
	}

	/**
	 * Create a new cart in the given region.
	 *
	 * @param string $region_id
	 * @return array ['cart' => [...]] on success, or an error shape.
	 */
	public function create_cart( string $region_id ) {
		return $this->post( '/store/carts', array( 'region_id' => $region_id ) );
	}

	/**
	 * Re-fetch the current state of a cart, e.g. after adding items or to
	 * render it on the cart/checkout pages.
	 *
	 * @param string $cart_id
	 * @return array ['cart' => [...]] on success, or an error shape (a bad
	 *               or expired cart id typically comes back as a 404 with
	 *               ['error' => true, 'code' => 404, ...]).
	 */
	public function get_cart( string $cart_id ) {
		return $this->request( "/store/carts/{$cart_id}", array(), false );
	}

	/**
	 * Add a line item (product variant + quantity) to a cart.
	 *
	 * @param string $cart_id
	 * @param string $variant_id
	 * @param int    $quantity
	 * @return array ['cart' => [...]] on success, or an error shape.
	 */
	public function add_line_item( string $cart_id, string $variant_id, int $quantity = 1 ) {
		return $this->post(
			"/store/carts/{$cart_id}/line-items",
			array(
				'variant_id' => $variant_id,
				'quantity'   => $quantity,
			)
		);
	}

	/**
	 * Remove a line item from a cart entirely.
	 *
	 * @param string $cart_id
	 * @param string $line_item_id
	 * @return array ⚠️ 成功時的形狀是
	 *               `['id' => ..., 'deleted' => true, 'parent' => [...cart...]]`，
	 *               呼叫端要讀 `['parent']` 取更新後的購物車，**不是** `['cart']`
	 *               ——已用真實 staging 環境的 DELETE 回應核對過，不是照其他
	 *               端點的形狀推測的。
	 */
	public function remove_line_item( string $cart_id, string $line_item_id ) {
		return $this->delete( "/store/carts/{$cart_id}/line-items/{$line_item_id}" );
	}

	/**
	 * Change a line item's quantity (WooCommerce cart page's "更新購物車").
	 *
	 * @param string $cart_id
	 * @param string $line_item_id
	 * @param int    $quantity
	 * @return array ['cart' => [...]] on success, or an error shape.
	 */
	public function update_line_item_quantity( string $cart_id, string $line_item_id, int $quantity ) {
		return $this->post(
			"/store/carts/{$cart_id}/line-items/{$line_item_id}",
			array( 'quantity' => $quantity )
		);
	}

	/**
	 * Apply a promotion/coupon code to a cart.
	 *
	 * @param string $cart_id
	 * @param string $code
	 * @return array ['cart' => [...]] on success. On an invalid/expired code,
	 *               Medusa responds with HTTP 400 and
	 *               `{"type":"invalid_data","message":"..."}` (not a 404) —
	 *               already verified against staging — so the error shape's
	 *               'message' is safe to show to the visitor as-is.
	 */
	public function add_promotion_code( string $cart_id, string $code ) {
		return $this->post(
			"/store/carts/{$cart_id}/promotions",
			array( 'promo_codes' => array( $code ) )
		);
	}

	/**
	 * Remove a previously-applied promotion/coupon code from a cart.
	 *
	 * @param string $cart_id
	 * @param string $code
	 * @return array ['cart' => [...]] on success, or an error shape.
	 */
	public function remove_promotion_code( string $cart_id, string $code ) {
		return $this->delete(
			"/store/carts/{$cart_id}/promotions",
			array( 'promo_codes' => array( $code ) )
		);
	}

	/**
	 * Attach the customer's email, shipping address, and billing address to
	 * a cart.
	 *
	 * @param string     $cart_id
	 * @param string     $email
	 * @param array      $shipping_address Expects keys like first_name,
	 *                                     last_name, address_1, city,
	 *                                     postal_code, country_code (lowercase
	 *                                     2-letter ISO code, e.g. 'fr').
	 * @param string     $token
	 * @param array|null $billing_address  Same shape as $shipping_address.
	 *                                     Omitted (not just empty) when null,
	 *                                     so callers that don't have a
	 *                                     billing address yet don't
	 *                                     accidentally null it out on Medusa.
	 * @return array ['cart' => [...]] on success, or an error shape.
	 */
	public function set_customer_info( string $cart_id, string $email, array $shipping_address, string $token = '', ?array $billing_address = null ) {
		$body = array(
			'email'            => $email,
			'shipping_address' => $shipping_address,
		);

		if ( null !== $billing_address ) {
			$body['billing_address'] = $billing_address;
		}

		if ( '' !== $token ) {
			return $this->api_request( 'POST', "/store/carts/{$cart_id}", $body, array(), $token );
		}

		return $this->post( "/store/carts/{$cart_id}", $body );
	}

	/**
	 * Patch arbitrary fields on a cart.
	 *
	 * 目前只用來寫 metadata（Line ID、訂單備註、之後的超商門市資訊等
	 * Medusa 沒有原生欄位的資料）。刻意不限制可傳的鍵，讓呼叫端決定，
	 * 但呼叫端要自己確保鍵名是 Medusa 認得的。
	 *
	 * @param string $cart_id
	 * @param array  $body    要更新的欄位，例如 ['metadata' => [...]]
	 * @param string $token   會員 token；訪客留空。
	 * @return array ['cart' => [...]] on success, or an error shape.
	 */
	public function update_cart( string $cart_id, array $body, string $token = '' ) {
		if ( '' !== $token ) {
			return $this->api_request( 'POST', "/store/carts/{$cart_id}", $body, array(), $token );
		}

		return $this->post( "/store/carts/{$cart_id}", $body );
	}

	/**
	 * List the shipping options available for a cart (depends on the
	 * cart's region/address). Not cached: availability can depend on the
	 * cart's current shipping address.
	 *
	 * `fields=+metadata` is required to tell CVS-pickup options apart from
	 * plain delivery ones — `scripts/setup-cvs-shipping.js` stamps
	 * `metadata.ecpay_logistics_sub_type` (e.g. `UNIMARTC2C`) on the two
	 * 超商取貨 options; without asking for it explicitly the Store API
	 * omits `metadata` entirely (verified against staging, not assumed).
	 *
	 * @param string $cart_id
	 * @return array ['shipping_options' => [...]] on success, or an error shape.
	 */
	public function get_shipping_options( string $cart_id ) {
		return $this->request(
			'/store/shipping-options',
			array(
				'cart_id' => $cart_id,
				'fields'  => '+metadata',
			),
			false
		);
	}

	/**
	 * URL that starts the ECPay CVS 電子地圖選店 redirect for a cart.
	 *
	 * Not an API call in the request()/api_request() sense — it's a plain
	 * URL the visitor's browser navigates to directly. The Medusa-side
	 * route (`GET /ecpay/logistics/map`) itself returns a full HTML page
	 * that auto-submits a POST straight to ECPay, so there is nothing for
	 * this plugin to build a form for; a plain `<a href>` is enough.
	 *
	 * @param string $cart_id
	 * @param string $logistics_sub_type e.g. `UNIMARTC2C`（7-11）、`FAMIC2C`（全家）。
	 * @return string
	 */
	public function get_cvs_map_url( string $cart_id, string $logistics_sub_type ) {
		return add_query_arg(
			array(
				'cart_id'  => $cart_id,
				'sub_type' => $logistics_sub_type,
			),
			$this->base_url . '/ecpay/logistics/map'
		);
	}

	/**
	 * Select a shipping method for a cart.
	 *
	 * @param string $cart_id
	 * @param string $option_id
	 * @return array ['cart' => [...]] on success, or an error shape.
	 */
	public function add_shipping_method( string $cart_id, string $option_id ) {
		return $this->post(
			"/store/carts/{$cart_id}/shipping-methods",
			array( 'option_id' => $option_id )
		);
	}

	/**
	 * Create a payment collection for a cart. Must happen before a payment
	 * session can be initialized.
	 *
	 * @param string $cart_id
	 * @return array ['payment_collection' => [...]] on success, or an error shape.
	 */
	public function create_payment_collection( string $cart_id ) {
		return $this->post( '/store/payment-collections', array( 'cart_id' => $cart_id ) );
	}

	/**
	 * Initialize a payment session on a payment collection using the given
	 * provider.
	 *
	 * Two providers are in play:
	 * - 'pp_ecpay_ecpay'    — 綠界 ECPay，真實金流。回傳的 session data 會含
	 *                         `params`（已算好 CheckMacValue 的表單欄位）與
	 *                         `action_url`（綠界付款頁），前台要把它 render 成
	 *                         自動送出的表單把消費者導過去。
	 * - 'pp_system_default' — Medusa 內建的測試用付款方式，會立即授權、不動到
	 *                         任何真實金錢。Phase 2 用它驗證流程機制，現在保留
	 *                         下來當作不想觸發真實金流時的測試路徑。
	 *
	 * @param string $payment_collection_id
	 * @param string $provider_id
	 * @return array ['payment_collection' => [...]] on success, or an error shape.
	 */
	/**
	 * @param string $payment_collection_id
	 * @param string $provider_id
	 * @param array  $data 傳給 provider 的額外資料。綠界用它接收顧客選的
	 *                     付款方式（`choose_payment` = Credit / ATM / BARCODE）。
	 *                     留空時 provider 會採用自己的預設。
	 * @return array
	 */
	public function create_payment_session( string $payment_collection_id, string $provider_id, array $data = array() ) {
		$body = array( 'provider_id' => $provider_id );

		if ( $data ) {
			$body['data'] = $data;
		}

		return $this->post(
			"/store/payment-collections/{$payment_collection_id}/payment-sessions",
			$body
		);
	}

	/**
	 * Complete a cart. On success this creates a real Medusa order and the
	 * cart cannot be reused afterwards.
	 *
	 * @param string $cart_id
	 * @return array ['type' => 'order', 'order' => [...]] on success, or an error shape.
	 */
	public function complete_cart( string $cart_id ) {
		return $this->post( "/store/carts/{$cart_id}/complete", array() );
	}

	/**
	 * Look up a completed order by id, e.g. to render the order
	 * confirmation page after checkout.
	 *
	 * @param string $order_id
	 * @return array ['order' => [...]] on success, or an error shape.
	 */
	public function get_order( string $order_id ) {
		// `+metadata` 是為了拿到 `metadata.order_code`（對外顯示用訂單編號，
		// 見 Medusa 端 workflows/steps/assign-order-code.ts）——Store API
		// 預設不會回傳 metadata，見 get_shipping_options() 同樣的說明。
		// `+subtotal`：2026-09-11 查證過，order.total 在對應
		// payment_collection 被取消時會變成 0，subtotal 不受影響，
		// order-confirmation.php 顯示總計改用 subtotal（見該檔案）。
		return $this->request(
			"/store/orders/{$order_id}",
			array( 'fields' => '+metadata,+subtotal' ),
			false
		);
	}

	/**
	 * Look up an order by ECPay's MerchantTradeNo, for the browser landing
	 * on OrderResultURL right after paying at ECPay.
	 *
	 * At that point we only have MerchantTradeNo (from ECPay's POST body) —
	 * no Medusa order id, no payment session id. This calls the Medusa
	 * backend's `GET /store/ecpay/order-by-merchant-trade-no`, which walks
	 * MerchantTradeNo -> payment session -> payment collection -> order for
	 * us server-side.
	 *
	 * Never cached: this is checked right after payment, when a stale
	 * "pending" result would make a customer refresh forever even after
	 * the real order has appeared.
	 *
	 * @param string $merchant_trade_no
	 * @return array ['status' => 'found', 'order' => [...]]
	 *               or ['status' => 'pending', 'reason' => '...']
	 *               or an ['error' => true, ...] shape on request failure.
	 */
	public function get_order_by_merchant_trade_no( string $merchant_trade_no ) {
		return $this->request(
			'/store/ecpay/order-by-merchant-trade-no',
			array( 'merchant_trade_no' => $merchant_trade_no ),
			false
		);
	}

	/**
	 * Register a Medusa customer identity and customer record, then obtain a
	 * normal customer JWT. Existing guest customers with the same email are
	 * handled by Medusa's customer-account workflow.
	 */
	public function register_customer( string $email, string $password, string $first_name, string $last_name = '' ) {
		$identity = $this->api_request(
			'POST',
			'/auth/customer/emailpass/register',
			array( 'email' => $email, 'password' => $password ),
			array(),
			'',
			false
		);

		if ( ! empty( $identity['error'] ) || empty( $identity['token'] ) ) {
			return $identity;
		}

		$customer = $this->api_request(
			'POST',
			'/store/customers',
			array(
				'email'      => $email,
				'first_name' => $first_name,
				'last_name'  => $last_name,
			),
			array(),
			$identity['token']
		);

		if ( ! empty( $customer['error'] ) ) {
			return $customer;
		}

		$login = $this->login_customer( $email, $password );
		if ( ! empty( $login['error'] ) ) {
			return $login;
		}

		$login['customer'] = $customer['customer'] ?? null;
		return $login;
	}

	public function login_customer( string $email, string $password ) {
		$result = $this->api_request( 'POST', '/auth/customer/emailpass', array( 'email' => $email, 'password' => $password ), array(), '', false );
		if ( ! empty( $result['error'] ) || empty( $result['token'] ) || ! empty( $result['verification_required'] ) ) return $result;
		$parts = explode( '.', $result['token'] );
		$claims = json_decode( base64_decode( strtr( $parts[1] ?? '', '-_', '+/' ) ), true );
		// A successful identity login may belong to an interrupted registration.
		// Only Medusa's authenticated create-customer workflow can attach it.
		if ( is_array( $claims ) && array_key_exists( 'actor_id', $claims ) && empty( $claims['actor_id'] ) ) {
			$result = $this->api_request( 'POST', '/auth/token/refresh', array(), array(), $result['token'], false );
		}
		if ( ! empty( $result['token'] ) ) {
			$customer = $this->get_current_customer( $result['token'] );
			if ( empty( $customer['customer'] ) ) return array( 'error' => true, 'message' => '目前無法讀取會員資料，請稍後再試。' );
		}
		return $result;
	}

	/**
	 * Exchanges a still-valid customer JWT for a fresh one, used by
	 * Neverland_Medusa_Member_Session::maybe_renew() so an active customer
	 * isn't logged out when the original token's lifetime runs out.
	 */
	public function refresh_customer_token( string $token ) {
		return $this->api_request( 'POST', '/auth/token/refresh', array(), array(), $token, false );
	}

	public function get_current_customer( string $token ) {
		return $this->api_request( 'GET', '/store/customers/me', array(), array(), $token );
	}

	/**
	 * `subtotal` 額外要來、不只是 `total`：2026-09-11 查證過（真實訂單
	 * 資料）——Medusa 的 order.total 在對應 payment_collection 狀態是
	 * "canceled" 時會變成 0，即使商品/運費明細都還在；subtotal（=
	 * item_total + shipping_total - discount_total）不受影響，一直是
	 * 訂單原本的金額。「總計」欄該顯示給客人的是「這筆訂單本來多少錢」，
	 * 不是 Medusa 內部「目前還欠多少」那個語意，所以 templates/
	 * order-history.php 改用 subtotal，不是 total（同一個修法也用在
	 * 後端 workflows/steps/lookup-order-status.ts）。
	 */
	public function get_customer_orders( string $token, int $limit = 100 ) {
		return $this->api_request(
			'GET',
			'/store/orders',
			array(),
			array(
				'limit'  => $limit,
				'order'  => '-created_at',
				'fields' => 'id,display_id,status,metadata,email,total,subtotal,currency_code,created_at,*items',
			),
			$token
		);
	}

	public function transfer_cart_to_customer( string $cart_id, string $token ) {
		return $this->api_request( 'POST', "/store/carts/{$cart_id}/customer", array(), array(), $token );
	}

	/**
	 * 會員優惠券錢包——領取代碼、查自己的錢包（分成可使用／已使用／
	 * 已失效三組）。見 [medusa_coupon_wallet] shortcode。
	 */
	public function claim_coupon( string $token, string $code ) {
		return $this->api_request( 'POST', '/store/coupon-wallet/claim', array( 'code' => $code ), array(), $token );
	}

	public function list_coupon_wallet( string $token ) {
		return $this->api_request( 'GET', '/store/coupon-wallet', array(), array(), $token );
	}

	/**
	 * Step 1 of Medusa's built-in forgot-password flow. Always returns 201
	 * regardless of whether the email exists (Medusa's own design, to avoid
	 * leaking account existence) — the controller must not undo that by
	 * showing a different message for a real vs. unknown email.
	 */
	public function request_password_reset( string $email ) {
		return $this->api_request(
			'POST',
			'/auth/customer/emailpass/reset-password',
			array( 'identifier' => $email ),
			array(),
			'',
			false
		);
	}

	/**
	 * Step 2 of the forgot-password flow. `$reset_token` is the short-lived
	 * (15 minute) JWT emailed to the customer — passed as a bearer token,
	 * not a normal login session token. No old-password check: possession
	 * of the JWT is the proof of identity (see Medusa's own
	 * `/auth/[actor_type]/[auth_provider]/update` route).
	 */
	public function set_new_password( string $reset_token, string $new_password ) {
		return $this->api_request(
			'POST',
			'/auth/customer/emailpass/update',
			array( 'password' => $new_password ),
			array(),
			$reset_token,
			false
		);
	}

	/**
	 * Requests Medusa to (re)send an email-verification code. Requires the
	 * customer's own logged-in token — Medusa's `/auth/verification/request`
	 * route resolves `entity_id`/`auth_identity_id` from that token's auth
	 * context, not from an arbitrary caller-supplied value.
	 */
	public function request_email_verification( string $token, string $email ) {
		return $this->api_request(
			'POST',
			'/auth/verification/request',
			array(
				'entity_id'     => $email,
				'entity_type'   => 'customer',
				'code_provider' => 'token',
			),
			array(),
			$token
		);
	}

	/**
	 * Confirms an email-verification code from the emailed link. No token
	 * needed — a visitor can click the link and confirm without being
	 * logged in (Medusa's own route allows unauthenticated confirmation).
	 */
	/**
	 * 2026-09-09：改打後端自己的 /store/customers/confirm-email-verification
	 * （不再直接打 Medusa 內建的 /auth/verification/confirm）——那支內建
	 * API 只確認驗證碼本身，不知道「顧客」這個概念，`email_verified_at`
	 * 這個欄位要另外寫。舊寫法是這裡確認完，另外在 render_verify_email()
	 * 裡「如果訪客當下剛好還有登入 session」才補寫這個欄位——訪客換一台
	 * 裝置/瀏覽器點驗證信連結時這個補寫會靜靜被跳過，Email 就永遠卡在
	 * 「本人信箱其實已驗證，但系統紀錄還是未驗證」。新的後端端點直接從
	 * 驗證碼解回 email 去找顧客寫入，不依賴呼叫端有沒有 session，同時也
	 * 會觸發訪客訂單自動歸戶（見後端 workflows/steps/reattach-guest-orders.ts）。
	 *
	 * 2026-09-10：修掉一個從那次改動就一直存在、從沒被抓到的真正的 bug——
	 * 這裡改打 `/store/customers/...` 之後，最後一個參數（是否帶
	 * `x-publishable-api-key`）忘了跟著從 `false` 改成 `true`。舊的
	 * `/auth/verification/confirm` 不需要這個 header（Medusa 的 auth
	 * 路由本來就不用），但換成 `/store/*` 路由之後就一定需要，缺了
	 * 這個 header 每次都會直接被 Medusa 擋成
	 * 「400 Publishable API key required」。這個 bug 讓「透過網站點驗證
	 * 連結」這個路徑從那次改動之後就沒有真的成功過一次——用
	 * `medusa exec` 或帶手動 header 的直接 API 呼叫測試完全測不出來，
	 * 只有從真正的 WordPress 網站發出的請求才會踩到，這也是為什麼
	 * 這麼久才被抓到（實際重現一次真實使用者回報「驗證碼無效」才挖出來，
	 * 過程中一度誤判成信件連結被預先訪問消耗掉驗證碼——那個推論本身合理
	 * 但不是這次的真正原因）。
	 */
	public function confirm_email_verification( string $code ) {
		return $this->api_request(
			'POST',
			'/store/customers/confirm-email-verification',
			array( 'code' => $code, 'code_provider' => 'token' ),
			array(),
			'',
			true
		);
	}

	/**
	 * Updates the logged-in customer's own profile fields (name, phone,
	 * company_name, metadata). Email is deliberately not settable here —
	 * it belongs to the Auth Module identity, not the Customer Module
	 * profile, and changing it is a separate (not yet built) flow.
	 */
	public function update_customer( string $token, array $payload ) {
		return $this->api_request( 'POST', '/store/customers/me', $payload, array(), $token );
	}

	/**
	 * 讓已登入會員直接更改密碼——這裡刻意不是呼叫 Medusa 內建的
	 * /auth/customer/emailpass/update（那支只認忘記密碼流程專用的短效
	 * token，一般登入拿到的 session token 打上去會被直接判定
	 * `401 Invalid token`，實測過），而是打後端自己實作的
	 * /store/customers/me/change-password（見 apps/backend 的
	 * workflows/steps/change-customer-password.ts），由它在伺服器端驗證
	 * 「目前密碼」是否正確、再真的更新密碼。
	 */
	public function change_password( string $token, string $current_password, string $new_password ) {
		return $this->api_request(
			'POST',
			'/store/customers/me/change-password',
			array(
				'current_password' => $current_password,
				'new_password'     => $new_password,
			),
			array(),
			$token
		);
	}

	public function list_addresses( string $token ) {
		return $this->api_request( 'GET', '/store/customers/me/addresses', array(), array(), $token );
	}

	public function create_address( string $token, array $payload ) {
		return $this->api_request( 'POST', '/store/customers/me/addresses', $payload, array(), $token );
	}

	public function update_address( string $token, string $address_id, array $payload ) {
		return $this->api_request( 'POST', "/store/customers/me/addresses/{$address_id}", $payload, array(), $token );
	}

	public function delete_address( string $token, string $address_id ) {
		return $this->api_request( 'DELETE', "/store/customers/me/addresses/{$address_id}", array(), array(), $token );
	}

	/**
	 * Resolves a member-submitted "order code + checkout email" pair to a
	 * Medusa order_id, via a small custom endpoint on the backend (Medusa's
	 * own filters don't support querying orders by `metadata`, see that
	 * endpoint's own docblock). Always returns `{order_id: string|null}` with
	 * a 200 — never a distinct error for "not found" vs "already claimed",
	 * so the caller must not construct a different user-facing message per
	 * outcome (same non-enumeration principle as request_password_reset()).
	 */
	public function lookup_order_by_code( string $order_code, string $email ) {
		return $this->api_request(
			'POST',
			'/store/order-transfer/lookup',
			array(
				'order_code' => $order_code,
				'email'      => $email,
			)
		);
	}

	/**
	 * Resolves a guest-submitted "order code + checkout email" pair straight
	 * to the order's current status — no login required, and unlike
	 * lookup_order_by_code() above this works whether or not the order has
	 * since been claimed to a member account (see the backend workflow's own
	 * docblock for why the two are deliberately separate lookups). Always
	 * returns `{order: {...}|null}` with a 200 — never a distinct error for
	 * "wrong code" vs "wrong email" vs "no such order" (same non-enumeration
	 * principle as request_password_reset()/lookup_order_by_code()).
	 */
	public function lookup_order_status( string $order_code, string $email ) {
		return $this->api_request(
			'POST',
			'/store/order-status/lookup',
			array(
				'order_code' => $order_code,
				'email'      => $email,
			)
		);
	}

	/**
	 * Step 1 of claiming a guest order: asks Medusa's built-in order-transfer
	 * workflow to request moving `$order_id` to the currently logged-in
	 * member (`$token`). Medusa itself emails a confirmation link to the
	 * order's *original* checkout email — not this member's email — and the
	 * transfer only completes once that link is used (accept_order_transfer()
	 * below), so this call succeeding does not by itself move the order.
	 */
	public function request_order_transfer( string $token, string $order_id ) {
		return $this->api_request( 'POST', "/store/orders/{$order_id}/transfer/request", array(), array(), $token );
	}

	/**
	 * Step 2: confirms a pending order transfer using the token from the
	 * confirmation email. No member login required — possession of the
	 * emailed token is the credential (the original guest who placed the
	 * order never had an account to log into), matching Medusa's own design
	 * for this endpoint.
	 */
	public function accept_order_transfer( string $order_id, string $transfer_token ) {
		return $this->api_request( 'POST', "/store/orders/{$order_id}/transfer/accept", array( 'token' => $transfer_token ) );
	}

	/**
	 * Registers a "please cancel this order" request from a logged-in member
	 * against one of their own orders. This does **not** cancel the order —
	 * it only records the request and notifies admins via Medusa's admin
	 * feed. The actual cancellation (and, for credit-card orders, the real
	 * ECPay refund) only happens when an admin reviews the request in Medusa
	 * and performs the native "Cancel order" action there (see the backend
	 * route's own docblock, api/store/orders/[id]/request-cancellation).
	 */
	public function request_order_cancellation( string $token, string $order_id, string $reason = '' ) {
		$body = array();
		if ( '' !== $reason ) {
			$body['reason'] = $reason;
		}
		return $this->api_request( 'POST', "/store/orders/{$order_id}/request-cancellation", $body, array(), $token );
	}

	/**
	 * JSON API request supporting both anonymous/auth endpoints and customer
	 * Store API calls. Customer tokens never leave the WordPress backend.
	 */
	private function api_request(
		string $method,
		string $path,
		array $body = array(),
		array $query = array(),
		string $token = '',
		bool $include_publishable_key = true
	) {
		$url     = add_query_arg( $query, $this->base_url . $path );
		$headers = array(
			'Accept'       => 'application/json',
			'Content-Type' => 'application/json',
		);

		if ( $include_publishable_key ) {
			$headers['x-publishable-api-key'] = $this->publishable_key;
		}

		if ( '' !== $token ) {
			$headers['Authorization'] = 'Bearer ' . $token;
		}

		$args = array(
			'method'  => $method,
			'timeout' => 10,
			'headers' => $headers,
		);

		if ( 'GET' !== $method ) {
			// PHP encodes an empty array as `[]`, but Medusa's POST validators
			// expect an empty JSON object (`{}`) for body-less actions such as
			// transferring a cart to the authenticated customer.
			$args['body'] = empty( $body ) ? '{}' : wp_json_encode( $body );
		}

		$response = wp_remote_request( $url, $args );
		if ( is_wp_error( $response ) ) {
			return array( 'error' => true, 'message' => $response->get_error_message() );
		}

		$code          = wp_remote_retrieve_response_code( $response );
		$response_body = wp_remote_retrieve_body( $response );
		if ( $code < 200 || $code >= 300 ) {
			return $this->build_error_response( $code, $response_body );
		}

		$decoded = json_decode( $response_body, true );
		if ( null === $decoded && JSON_ERROR_NONE !== json_last_error() ) {
			return array( 'error' => true, 'message' => __( 'Could not decode API response as JSON.', 'neverland-medusa' ) );
		}

		return is_array( $decoded ) ? $decoded : array();
	}
}
