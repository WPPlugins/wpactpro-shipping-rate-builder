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
		$subtotal   = 0.0;
		$weight     = 0.0;
		$item_count = 0;
		$products   = array();
		$categories = array();
		$classes    = array();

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

			$terms = get_the_terms( $parent_id, 'product_cat' );
			foreach ( is_array( $terms ) ? $terms : array() as $term ) {
				if ( $term instanceof \WP_Term ) {
					$categories[] = $term->term_id;
				}
			}
			$slug = $product->get_shipping_class();
			if ( '' !== $slug ) {
				$classes[] = $slug;
			}
		}

		$user  = wp_get_current_user();
		$roles = $user->exists() ? array_values( (array) $user->roles ) : array();

		$cart    = WC()->cart;
		$coupons = $cart ? array_map( 'strval', (array) $cart->get_applied_coupons() ) : array();

		return new CartContext(
			$subtotal,
			$weight,
			$item_count,
			array_unique( $products ),
			array_unique( $categories ),
			array_unique( $classes ),
			$roles,
			time(),
			$coupons
		);
	}
}
