<?php
namespace WPActpro\ShippingRules\Domain\Cost;

use WPActpro\ShippingRules\Domain\CartContext;

/**
 * Maps a rule's cost document to a money amount for a given package.
 * Cost types: flat, per_item, per_weight, percentage — plus additive tiers
 * (free tier: ≤5 rows enforced at write time, not here) and free_over.
 */
final class Calculator {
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
			case 'percentage':
				$total = $ctx->subtotal() * $amount / 100;
				break;
			case 'flat':
			default:
				$total = $amount;
		}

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
