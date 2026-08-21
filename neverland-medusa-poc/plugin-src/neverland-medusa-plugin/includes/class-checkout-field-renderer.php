<?php
/**
 * Renders a checkout field definition as WooCommerce-compatible markup.
 *
 * 輸出刻意逐項對齊 WooCommerce 11 的 `woocommerce_form_field()`：
 *
 *   <p class="form-row ..." id="{key}_field" data-priority="{n}">
 *     <label for="{key}" class="required_field">
 *       {label}&nbsp;<span class="required" aria-hidden="true">*</span>
 *     </label>
 *     <span class="woocommerce-input-wrapper">
 *       <input type="text" class="input-text" name="{key}" id="{key}" ... />
 *     </span>
 *   </p>
 *
 * 這樣 OceanWP（以及任何針對 WooCommerce 寫的模板）的既有 CSS 可以
 * 直接命中，不必為 Medusa 另寫一套版面。
 *
 * 註：WooCommerce 11 的必填星號已改用 <span class="required">，
 * 不再是舊版的 <abbr class="required" title="required">。這裡跟著
 * 新版走，因為 OceanWP 目前搭配的就是 WC 11。
 *
 * @package Neverland_Medusa
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Neverland_Checkout_Field_Renderer {

	/**
	 * 渲染單一欄位。
	 *
	 * @param string $key   欄位 key，例如 billing_first_name
	 * @param array  $field 欄位定義
	 * @param mixed  $value 已填入的值
	 * @return string HTML
	 */
	public static function render( $key, array $field, $value = '' ) {
		$type = $field['type'] ?? 'text';

		if ( 'hidden' === $type ) {
			return sprintf(
				'<input type="hidden" name="%1$s" id="%1$s" value="%2$s" />',
				esc_attr( $key ),
				esc_attr( '' !== $value ? $value : ( $field['default'] ?? '' ) )
			);
		}

		$required = ! empty( $field['required'] );

		$label = sprintf(
			'<label for="%1$s" class="%2$s">%3$s%4$s</label>',
			esc_attr( $key ),
			$required ? 'required_field' : '',
			esc_html( $field['label'] ?? '' ),
			$required
				? '&nbsp;<span class="required" aria-hidden="true">*</span>'
				: '&nbsp;<span class="optional">' . esc_html__( '(選填)', 'neverland-medusa' ) . '</span>'
		);

		$input = 'textarea' === $type
			? self::render_textarea( $key, $field, $value, $required )
			: self::render_input( $key, $field, $value, $required );

		return sprintf(
			'<p class="%1$s" id="%2$s_field" data-priority="%3$s">%4$s<span class="woocommerce-input-wrapper">%5$s</span></p>',
			esc_attr( Neverland_Checkout_Fields::wrapper_class( $field ) ),
			esc_attr( $key ),
			esc_attr( (string) ( $field['priority'] ?? '' ) ),
			$label,
			$input
		);
	}

	/**
	 * @param string $key
	 * @param array  $field
	 * @param mixed  $value
	 * @param bool   $required
	 * @return string
	 */
	protected static function render_input( $key, array $field, $value, $required ) {
		$attrs = array(
			'type'  => $field['type'] ?? 'text',
			'class' => 'input-text',
			'name'  => $key,
			'id'    => $key,
			'value' => '' !== $value ? $value : ( $field['default'] ?? '' ),
		);

		if ( ! empty( $field['placeholder'] ) ) {
			$attrs['placeholder'] = $field['placeholder'];
		}

		if ( ! empty( $field['autocomplete'] ) ) {
			$attrs['autocomplete'] = $field['autocomplete'];
		}

		if ( $required ) {
			$attrs['required']      = 'required';
			$attrs['aria-required'] = 'true';
		}

		if ( ! empty( $field['maxlength'] ) ) {
			$attrs['maxlength'] = $field['maxlength'];
		}

		if ( ! empty( $field['readonly'] ) ) {
			$attrs['readonly'] = 'readonly';
		}

		return '<input ' . self::attrs_to_string( $attrs ) . ' />';
	}

	/**
	 * @param string $key
	 * @param array  $field
	 * @param mixed  $value
	 * @param bool   $required
	 * @return string
	 */
	protected static function render_textarea( $key, array $field, $value, $required ) {
		$attrs = array(
			'class' => 'input-text',
			'name'  => $key,
			'id'    => $key,
			'rows'  => $field['rows'] ?? 2,
			'cols'  => $field['cols'] ?? 5,
		);

		if ( ! empty( $field['placeholder'] ) ) {
			$attrs['placeholder'] = $field['placeholder'];
		}

		if ( $required ) {
			$attrs['required']      = 'required';
			$attrs['aria-required'] = 'true';
		}

		return '<textarea ' . self::attrs_to_string( $attrs ) . '>' . esc_textarea( (string) $value ) . '</textarea>';
	}

	/**
	 * @param array $attrs
	 * @return string
	 */
	protected static function attrs_to_string( array $attrs ) {
		$out = array();

		foreach ( $attrs as $name => $value ) {
			$out[] = sprintf( '%s="%s"', esc_attr( $name ), esc_attr( (string) $value ) );
		}

		return implode( ' ', $out );
	}

	/**
	 * 渲染整個區塊的欄位。
	 *
	 * @param string $section billing | shipping | additional
	 * @param array  $values  已填入的值，key 為欄位 key
	 * @return string
	 */
	public static function render_section( $section, array $values = array() ) {
		$html = '';

		foreach ( Neverland_Checkout_Fields::get( $section ) as $key => $field ) {
			$html .= self::render( $key, $field, $values[ $key ] ?? '' );
		}

		return $html;
	}
}
