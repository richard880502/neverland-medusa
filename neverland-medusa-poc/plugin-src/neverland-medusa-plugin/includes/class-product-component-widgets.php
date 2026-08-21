<?php
/**
 * Independent Elementor building blocks for the current Medusa product.
 * Every widget resolves the product from `/product/{handle}/`, so one
 * Elementor template automatically works for current and future products.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

abstract class Neverland_Medusa_Product_Component_Widget extends \Elementor\Widget_Base {

	public function get_categories() {
		return array( 'general' );
	}

	public function get_keywords() {
		return array( 'medusa', 'product', 'neverland', 'oceanwp' );
	}

	protected function get_current_product() {
		$product = Neverland_Medusa_Current_Product::get();
		return is_array( $product ) && empty( $product['error'] ) ? $product : null;
	}

	protected function enqueue_product_assets() {
		wp_enqueue_style(
			'neverland-medusa-widget',
			NEVERLAND_MEDUSA_URL . 'assets/css/widget.css',
			array(),
			NEVERLAND_MEDUSA_VERSION
		);
		neverland_medusa_enqueue_oceanwp_styles();
		wp_enqueue_script(
			'neverland-medusa-single-product',
			NEVERLAND_MEDUSA_URL . 'assets/js/single-product.js',
			array(),
			NEVERLAND_MEDUSA_VERSION,
			true
		);
	}

	protected function render_missing_product() {
		echo '<p class="neverland-medusa-error">' . esc_html__( '此元件只會在 Medusa 商品網址中顯示商品資料。', 'neverland-medusa' ) . '</p>';
	}
}

class Neverland_Medusa_Product_Title_Widget extends Neverland_Medusa_Product_Component_Widget {
	public function get_name() { return 'neverland_medusa_product_title'; }
	public function get_title() { return __( 'Medusa Product Title', 'neverland-medusa' ); }
	public function get_icon() { return 'eicon-product-title'; }

	protected function render() {
		$this->enqueue_product_assets();
		$product = $this->get_current_product();
		if ( ! $product ) { $this->render_missing_product(); return; }
		echo '<h1 class="nvmd-product-single__title nvmd-product-component--title">' . esc_html( $product['title'] ?? '' ) . '</h1>';
	}
}

class Neverland_Medusa_Product_Navigation_Widget extends Neverland_Medusa_Product_Component_Widget {
	public function get_name() { return 'neverland_medusa_product_navigation'; }
	public function get_title() { return __( 'Medusa Product Navigation', 'neverland-medusa' ); }
	public function get_icon() { return 'eicon-navigation-horizontal'; }

	protected function render() {
		$this->enqueue_product_assets();
		$product = $this->get_current_product();
		if ( ! $product ) { $this->render_missing_product(); return; }

		$categories = $product['categories'] ?? array();
		$category_id = null;
		foreach ( $categories as $category ) {
			if ( 'neverland' !== strtolower( $category['handle'] ?? '' ) ) {
				$category_id = $category['id'] ?? null;
				break;
			}
		}
		if ( ! $category_id && ! empty( $categories[0]['id'] ) ) {
			$category_id = $categories[0]['id'];
		}
		if ( ! $category_id ) { return; }

		$client = new Neverland_Medusa_Client();
		$result = $client->get_products( array( 'category_id' => $category_id, 'limit' => 100, 'order' => '-created_at' ) );
		$products = $result['products'] ?? array();
		$current_index = null;
		foreach ( $products as $index => $candidate ) {
			if ( ( $candidate['id'] ?? '' ) === ( $product['id'] ?? '' ) ) { $current_index = $index; break; }
		}
		if ( null === $current_index ) { return; }
		$neighbors = array( 'previous' => $products[ $current_index + 1 ] ?? null, 'next' => $products[ $current_index - 1 ] ?? null );
		?>
		<nav class="nvmd-product-single__navigation nvmd-product-component--navigation" aria-label="<?php esc_attr_e( '商品導覽', 'neverland-medusa' ); ?>">
			<?php foreach ( array( 'previous' => '‹', 'next' => '›' ) as $direction => $symbol ) : ?>
				<?php $neighbor = $neighbors[ $direction ] ?? null; if ( empty( $neighbor['handle'] ) ) { continue; } ?>
				<a href="<?php echo esc_url( home_url( '/product/' . rawurlencode( $neighbor['handle'] ) . '/' ) ); ?>" aria-label="<?php echo esc_attr( $neighbor['title'] ?? '' ); ?>"><?php echo esc_html( $symbol ); ?></a>
			<?php endforeach; ?>
		</nav>
		<?php
	}
}

class Neverland_Medusa_Product_Gallery_Widget extends Neverland_Medusa_Product_Component_Widget {
	public function get_name() { return 'neverland_medusa_product_gallery'; }
	public function get_title() { return __( 'Medusa Product Gallery', 'neverland-medusa' ); }
	public function get_icon() { return 'eicon-gallery-grid'; }

	protected function render() {
		$this->enqueue_product_assets();
		$product = $this->get_current_product();
		if ( ! $product ) { $this->render_missing_product(); return; }

		$images = ! empty( $product['images'] ) && is_array( $product['images'] ) ? $product['images'] : array();
		if ( empty( $images ) && ! empty( $product['thumbnail'] ) ) {
			$images[] = array( 'url' => $product['thumbnail'] );
		}
		?>
		<div class="neverland-medusa-single-product nvmd-product-component nvmd-product-component--gallery">
			<div class="nvmd-product-single__gallery">
				<?php if ( $images ) : ?>
					<?php $first_url = $images[0]['url'] ?? ''; ?>
					<a class="nvmd-product-single__main-image-link" href="<?php echo esc_url( $first_url ); ?>">
						<img class="nvmd-product-single__main-image" src="<?php echo esc_url( $first_url ); ?>" alt="<?php echo esc_attr( $product['title'] ?? '' ); ?>" />
					</a>
					<?php if ( count( $images ) > 1 ) : ?>
						<div class="nvmd-product-single__thumbnails">
							<?php foreach ( $images as $index => $image ) : ?>
								<?php if ( empty( $image['url'] ) ) { continue; } ?>
								<button type="button" class="nvmd-product-single__thumbnail<?php echo 0 === $index ? ' is-active' : ''; ?>" data-nvmd-gallery-image="<?php echo esc_attr( $image['url'] ); ?>">
									<img src="<?php echo esc_url( $image['url'] ); ?>" alt="" loading="lazy" />
								</button>
							<?php endforeach; ?>
						</div>
					<?php endif; ?>
				<?php else : ?>
					<div class="neverland-medusa-card__image-placeholder"></div>
				<?php endif; ?>
			</div>
		</div>
		<?php
	}
}

class Neverland_Medusa_Product_Price_Widget extends Neverland_Medusa_Product_Component_Widget {
	public function get_name() { return 'neverland_medusa_product_price'; }
	public function get_title() { return __( 'Medusa Product Price', 'neverland-medusa' ); }
	public function get_icon() { return 'eicon-product-price'; }

	protected function render() {
		$this->enqueue_product_assets();
		$product = $this->get_current_product();
		if ( ! $product ) { $this->render_missing_product(); return; }
		$price = ! empty( $product['variants'][0] ) ? neverland_medusa_format_price( $product['variants'][0] ) : null;
		echo '<p class="nvmd-product-single__price nvmd-product-component--price" data-nvmd-price>' . esc_html( $price ?: __( 'Price unavailable', 'neverland-medusa' ) ) . '</p>';
	}
}

class Neverland_Medusa_Product_Purchase_Widget extends Neverland_Medusa_Product_Component_Widget {
	public function get_name() { return 'neverland_medusa_product_purchase'; }
	public function get_title() { return __( 'Medusa Product Purchase', 'neverland-medusa' ); }
	public function get_icon() { return 'eicon-product-add-to-cart'; }

	protected function render() {
		$this->enqueue_product_assets();
		$product = $this->get_current_product();
		if ( ! $product ) { $this->render_missing_product(); return; }

		$variant = $product['variants'][0] ?? null;
		if ( empty( $variant['id'] ) ) { echo '<p class="neverland-medusa-error">' . esc_html__( 'This product has no purchasable variant.', 'neverland-medusa' ) . '</p>'; return; }

		$selected_ids = wp_list_pluck( $variant['options'] ?? array(), 'id' );
		$field_uid = sanitize_html_class( $this->get_id() . '-' . ( $product['id'] ?? 'product' ) );
		$variant_map = neverland_medusa_build_variant_map( $product );
		?>
		<div class="neverland-medusa-single-product nvmd-product-component nvmd-product-component--purchase">
			<div data-nvmd-variant-map="<?php echo esc_attr( wp_json_encode( $variant_map ) ); ?>">
				<form class="nvmd-product-single__form" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="<?php echo esc_attr( Neverland_Cart_Controller::ADD_TO_CART_ACTION ); ?>" />
					<input type="hidden" name="variant_id" value="<?php echo esc_attr( $variant['id'] ); ?>" data-nvmd-variant-input />
					<?php wp_nonce_field( Neverland_Cart_Controller::ADD_TO_CART_ACTION, Neverland_Cart_Controller::ADD_TO_CART_NONCE_FIELD ); ?>
					<?php if ( ! empty( $product['options'] ) ) : ?>
						<table class="nvmd-product-single__variations" cellspacing="0" role="presentation"><tbody>
							<?php foreach ( $product['options'] as $option ) : ?>
								<?php if ( empty( $option['values'] ) ) { continue; } ?>
								<tr><td class="label"><label for="<?php echo esc_attr( $field_uid . '-' . ( $option['id'] ?? '' ) ); ?>"><?php echo esc_html( $option['title'] ?? '' ); ?></label></td><td class="value">
									<select id="<?php echo esc_attr( $field_uid . '-' . ( $option['id'] ?? '' ) ); ?>" data-nvmd-option-select>
										<?php foreach ( $option['values'] as $value ) : ?>
											<?php if ( empty( $value['id'] ) ) { continue; } ?>
											<option value="<?php echo esc_attr( $value['id'] ); ?>" <?php selected( in_array( $value['id'], $selected_ids, true ), true ); ?>><?php echo esc_html( $value['value'] ?? '' ); ?></option>
										<?php endforeach; ?>
									</select>
								</td></tr>
							<?php endforeach; ?>
						</tbody></table>
					<?php endif; ?>
					<div class="nvmd-product-single__quantity"><label class="screen-reader-text" for="<?php echo esc_attr( $field_uid . '-qty' ); ?>"><?php esc_html_e( '數量', 'neverland-medusa' ); ?></label><input type="number" id="<?php echo esc_attr( $field_uid . '-qty' ); ?>" name="quantity" value="1" min="1" step="1" /></div>
					<button type="submit" class="nvmd-product-single__add-to-cart" data-nvmd-add-to-cart-button><?php esc_html_e( '加入購物車', 'neverland-medusa' ); ?></button>
					<button type="submit" name="nvmd_buy_now" value="1" class="nvmd-product-single__buy-now"><?php esc_html_e( '立即結帳', 'neverland-medusa' ); ?></button>
				</form>
			</div>
		</div>
		<?php
	}
}

class Neverland_Medusa_Product_Meta_Widget extends Neverland_Medusa_Product_Component_Widget {
	public function get_name() { return 'neverland_medusa_product_meta'; }
	public function get_title() { return __( 'Medusa Product Meta', 'neverland-medusa' ); }
	public function get_icon() { return 'eicon-product-meta'; }

	protected function render() {
		$this->enqueue_product_assets();
		$product = $this->get_current_product();
		if ( ! $product ) { $this->render_missing_product(); return; }
		$variant = $product['variants'][0] ?? array();
		$categories = $product['categories'] ?? array();
		?>
		<div class="nvmd-product-single__meta nvmd-product-component--meta">
			<?php if ( ! empty( $variant['sku'] ) ) : ?><span><?php esc_html_e( '貨號：', 'neverland-medusa' ); ?><?php echo esc_html( $variant['sku'] ); ?></span><?php endif; ?>
			<?php if ( $categories ) : ?><span><?php esc_html_e( '分類：', 'neverland-medusa' ); ?><?php echo esc_html( implode( '、', wp_list_pluck( $categories, 'name' ) ) ); ?></span><?php endif; ?>
		</div>
		<?php
	}
}

class Neverland_Medusa_Product_Tabs_Widget extends Neverland_Medusa_Product_Component_Widget {
	public function get_name() { return 'neverland_medusa_product_tabs'; }
	public function get_title() { return __( 'Medusa Product Tabs', 'neverland-medusa' ); }
	public function get_icon() { return 'eicon-tabs'; }

	protected function render() {
		$this->enqueue_product_assets();
		$product = $this->get_current_product();
		if ( ! $product ) { $this->render_missing_product(); return; }
		$description_html = $product['metadata']['description_html'] ?? '';
		?>
		<div class="neverland-medusa-single-product nvmd-product-component nvmd-product-component--tabs">
			<div class="nvmd-product-single__tabs">
				<button type="button" class="nvmd-product-single__tab is-active" data-nvmd-tab="description"><?php esc_html_e( '描述', 'neverland-medusa' ); ?></button>
				<button type="button" class="nvmd-product-single__tab" data-nvmd-tab="information"><?php esc_html_e( '額外資訊', 'neverland-medusa' ); ?></button>
				<div class="nvmd-product-single__tab-panel is-active" data-nvmd-tab-panel="description"><?php echo $description_html ? wp_kses_post( $description_html ) : wpautop( esc_html( $product['description'] ?? '' ) ); ?></div>
				<div class="nvmd-product-single__tab-panel" data-nvmd-tab-panel="information"><table><tbody><?php foreach ( $product['options'] ?? array() as $option ) : ?><tr><th><?php echo esc_html( $option['title'] ?? '' ); ?></th><td><?php echo esc_html( implode( ', ', wp_list_pluck( $option['values'] ?? array(), 'value' ) ) ); ?></td></tr><?php endforeach; ?></tbody></table></div>
			</div>
		</div>
		<?php
	}
}

class Neverland_Medusa_Related_Products_Widget extends Neverland_Medusa_Product_Component_Widget {
	public function get_name() { return 'neverland_medusa_related_products'; }
	public function get_title() { return __( 'Medusa Related Products', 'neverland-medusa' ); }
	public function get_icon() { return 'eicon-products'; }

	protected function render() {
		$this->enqueue_product_assets();
		$product = $this->get_current_product();
		if ( ! $product || empty( $product['id'] ) ) { $this->render_missing_product(); return; }
		$client = new Neverland_Medusa_Client();
		$related_products = $client->get_related_products( $product['id'] );
		if ( ! $related_products ) { return; }
		?>
		<div class="neverland-medusa-related-products nvmd-product-component--related"><h2><?php esc_html_e( '相關商品', 'neverland-medusa' ); ?></h2><ul class="nvmd-product-grid"><?php foreach ( $related_products as $product ) { include NEVERLAND_MEDUSA_PATH . 'templates/partials/product-card.php'; } ?></ul></div>
		<?php
	}
}
