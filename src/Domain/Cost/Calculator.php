<?php
namespace WPActpro\ShippingRules\Domain\Cost;

use WPActpro\ShippingRules\Domain\CartContext;

/**
 * Maps a rule's cost document to a money amount for a given package.
 * Cost types: flat, per_item, per_weight, per_billable_weight, percentage —
 * plus an optional per_item_extra added to any of them, additive tiers (free
 * tier: ≤5 rows enforced at write time, not here) and free_over.
 */
final class Calculator {
	/**
	 * Cart volume per unit of dimensional weight, from the merchant's courier:
	 * a number, or a callable returning one. 0 when not set; per_billable_weight
	 * then declines to price.
	 *
	 * A callable because the calculator is built once per request and the
	 * setting can change after that; it is read when a cost is priced.
	 *
	 * @var float|callable
	 */
	private $dim_divisor;

	/**
	 * @param float|callable $dim_divisor Divisor, or a callable returning it.
	 */
	public function __construct( $dim_divisor = 0.0 ) {
		$this->dim_divisor = $dim_divisor;
	}

	public function calculate( array $cost, CartContext $ctx ): float {
		$free_over = $cost['free_over'] ?? null;
		if ( null !== $free_over && '' !== $free_over && $ctx->subtotal() >= (float) $free_over ) {
			return 0.0;
		}

		$amount = (float) ( $cost['amount'] ?? 0 );
		switch ( $cost['type'] ?? 'flat' ) {
			case 'per_item':
				$total = $amount * $ctx->item_count();
				break;
			case 'per_weight':
				$total = $amount * $ctx->total_weight();
				break;
			case 'per_billable_weight':
				$total = $amount * $this->billable_weight( $ctx );
				break;
			case 'percentage':
				$total = $ctx->subtotal() * $amount / 100;
				break;
			case 'flat':
			default:
				$total = $amount;
		}

		// A handling amount per item on top of the base, whatever its type.
		$total += (float) ( $cost['per_item_extra'] ?? 0 ) * $ctx->item_count();

		foreach ( (array) ( $cost['tiers'] ?? array() ) as $tier ) {
			$metric = $this->metric_value( (string) ( $tier['metric'] ?? '' ), $ctx );
			$min    = (float) ( $tier['min'] ?? 0 );
			$max    = $tier['max'] ?? null;
			if ( $metric < $min || ( null !== $max && '' !== $max && $metric > (float) $max ) ) {
				continue;
			}
			$tier_amount = (float) ( $tier['amount'] ?? 0 );
			$total      += ! empty( $tier['per_unit'] ) ? $tier_amount * $metric : $tier_amount;
		}

		return max( 0.0, round( $total, 4 ) );
	}

	/**
	 * The weight a courier bills: the larger of the actual weight and the
	 * dimensional weight (volume ÷ divisor), so a big light parcel pays for its
	 * size and a small heavy one for its weight.
	 *
	 * Refuses, like the Dimensional weight condition, when an item has no
	 * dimensions or no divisor is set: measuring the rest of the cart would
	 * under-charge without anyone noticing.
	 *
	 * @throws UnpricedCost When the cart cannot be measured.
	 */
	private function billable_weight( CartContext $ctx ): float {
		if ( array() !== $ctx->items_missing_dimensions() ) {
			throw new UnpricedCost( UnpricedCost::MISSING_DIMENSIONS ); // phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- a constant; the message is escaped in UnpricedCost.
		}
		$divisor = (float) ( is_callable( $this->dim_divisor ) ? ( $this->dim_divisor )() : $this->dim_divisor );
		if ( $divisor <= 0 || ! is_finite( $divisor ) ) {
			throw new UnpricedCost( UnpricedCost::NO_DIVISOR ); // phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- a constant; the message is escaped in UnpricedCost.
		}
		return max( $ctx->total_weight(), $ctx->total_volume() / $divisor );
	}

	private function metric_value( string $metric, CartContext $ctx ): float {
		switch ( $metric ) {
			case 'cart_weight':
				return $ctx->total_weight();
			case 'cart_subtotal':
				return $ctx->subtotal();
			case 'item_quantity':
			default:
				return (float) $ctx->item_count();
		}
	}
}
