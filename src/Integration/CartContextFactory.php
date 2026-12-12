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
			->with_destination(
				(string) ( $destination['postcode'] ?? '' ),
				(string) ( $destination['city'] ?? '' ),
				(string) ( $destination['country'] ?? '' )
			)
			->with_customer( $user->exists() ? (int) $user->ID : 0 )
			->with_lines( $lines );
	}
}
