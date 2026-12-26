<?php
namespace WPActpro\ShippingRules\Integration;

use WPActpro\ShippingRules\Domain\CartContext;

/**
 * The only place package → CartContext translation happens. Reads totals as
 * WooCommerce presents them (doc 15: never recompute prices) and skips items
 * WooCommerce says don't ship.
 */
final class CartContextFactory {
	/** @param array $package WooCommerce shipping package. */
	public function from_package( array $package ): CartContext {
		$subtotal           = 0.0;
		$weight             = 0.0;
		$item_count         = 0;
		$products           = array();
		$categories         = array();
		$tags               = array();
		$attribute_terms    = array();
		$classes            = array();
		$total_volume       = 0.0;
		$max_dimension      = 0.0;
		$missing_dimensions = array();
		$lines              = array();

		foreach ( (array) ( $package['contents'] ?? array() ) as $item ) {
			$product = $item['data'] ?? null;
			if ( ! $product instanceof \WC_Product || ! $product->needs_shipping() ) {
				continue;
			}
			$qty         = (int) ( $item['quantity'] ?? 1 );
			$subtotal   += (float) ( $item['line_subtotal'] ?? 0 );
			$item_count += $qty;
			$weight     += (float) $product->get_weight() * $qty;

			$parent_id  = $product->get_parent_id() ? $product->get_parent_id() : $product->get_id();
			$products[] = $product->get_id();
			$products[] = $parent_id;

			$terms           = get_the_terms( $parent_id, 'product_cat' );
			$line_categories = array();
			foreach ( is_array( $terms ) ? $terms : array() as $term ) {
				if ( $term instanceof \WP_Term ) {
					$categories[]      = $term->term_id;
					$line_categories[] = $term->term_id;
				}
			}
			// Tags, like categories, live on the parent of a variation.
			$tag_terms = get_the_terms( $parent_id, 'product_tag' );
			foreach ( is_array( $tag_terms ) ? $tag_terms : array() as $term ) {
				if ( $term instanceof \WP_Term ) {
					$tags[] = $term->term_id;
				}
			}

			$attribute_terms = array_merge( $attribute_terms, $this->attribute_terms( $product, (array) ( $item['variation'] ?? array() ) ) );

			$lines[] = array(
				'categories' => $line_categories,
				'subtotal'   => (float) ( $item['line_subtotal'] ?? 0 ),
			);

			$slug = $product->get_shipping_class();
			if ( '' !== $slug ) {
				$classes[] = $slug;
			}

			// Dimensions are optional in WooCommerce, and the getters return
			// '' rather than 0 when unset — so an empty string must be treated
			// as "not measured", not as a zero-sized product.
			$length = (string) $product->get_length();
			$width  = (string) $product->get_width();
			$height = (string) $product->get_height();

			if ( '' === $length || '' === $width || '' === $height ) {
				$missing_dimensions[] = $product->get_name();
			} else {
				$total_volume += (float) $length * (float) $width * (float) $height * $qty;
				$max_dimension = max( $max_dimension, (float) $length, (float) $width, (float) $height );
			}
		}

		$user  = wp_get_current_user();
		$roles = $user->exists() ? array_values( (array) $user->roles ) : array();

		$cart    = WC()->cart;
		$coupons = $cart ? array_map( 'strval', (array) $cart->get_applied_coupons() ) : array();

		// Any destination key may be absent — a guest who has not entered an
		// address yet must yield empty strings, not a notice.
		$destination = (array) ( $package['destination'] ?? array() );

		return ( new CartContext(
			$subtotal,
			$weight,
			$item_count,
			array_unique( $products ),
			array_unique( $categories ),
			array_unique( $classes ),
			$roles,
			time(),
			$coupons
		) )
			->with_dimensions( $total_volume, $max_dimension, $missing_dimensions )
			->with_tags( $tags )
			->with_attribute_terms( $attribute_terms )
			->with_destination(
				(string) ( $destination['postcode'] ?? '' ),
				(string) ( $destination['city'] ?? '' ),
				(string) ( $destination['country'] ?? '' )
			)
			->with_customer( $user->exists() ? (int) $user->ID : 0 )
			->with_lines( $lines );
	}

	/**
	 * The global attribute values (pa_* term ids) one cart line carries.
	 *
	 * A variation counts with its own value for each variation attribute, or,
	 * where it allows "any", the value the shopper chose (the cart item's
	 * `variation` array), plus its parent's attributes that are not used for
	 * variations. It never counts its siblings' values, which the parent also
	 * lists. Any other product counts with its own attributes. Custom
	 * attributes typed on one product have no shared terms, so they are left out.
	 *
	 * @param \WC_Product $product The cart line's product.
	 * @param array       $chosen  The line's `variation` array (attribute_pa_x => slug).
	 * @return int[]
	 */
	private function attribute_terms( \WC_Product $product, array $chosen ): array {
		$ids    = array();
		$source = $product->get_attributes();

		if ( $product->is_type( 'variation' ) ) {
			foreach ( (array) $source as $taxonomy => $slug ) {
				$taxonomy = (string) $taxonomy;
				if ( 0 !== strpos( $taxonomy, 'pa_' ) || ! taxonomy_exists( $taxonomy ) ) {
					continue;
				}
				$slug = '' !== (string) $slug ? (string) $slug : (string) ( $chosen[ 'attribute_' . $taxonomy ] ?? '' );
				$term = '' !== $slug ? get_term_by( 'slug', $slug, $taxonomy ) : false;
				if ( $term instanceof \WP_Term ) {
					$ids[] = $term->term_id;
				}
			}
			$parent = wc_get_product( $product->get_parent_id() );
			$source = $parent ? $parent->get_attributes() : array();
		}

		foreach ( (array) $source as $attribute ) {
			if ( ! $attribute instanceof \WC_Product_Attribute || ! $attribute->is_taxonomy() ) {
				continue;
			}
			if ( $product->is_type( 'variation' ) && $attribute->get_variation() ) {
				continue; // The variation's own value was counted above.
			}
			foreach ( (array) $attribute->get_options() as $term_id ) {
				$ids[] = (int) $term_id;
			}
		}

		return $ids;
	}
}
