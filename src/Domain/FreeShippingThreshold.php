<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * Derives the free-shipping threshold from the rules themselves (doc 10:
 * capability lives on the rule, not in a duplicate global setting). The
 * progress bar consumes this.
 */
final class FreeShippingThreshold {
	/**
	 * @param array[] $rule_documents Raw rule documents.
	 * @return float|null Lowest applicable threshold, or null when no
	 *                    unconditional free-shipping path exists.
	 */
	public static function threshold( array $rule_documents ): ?float {
		$candidates = array();

		foreach ( $rule_documents as $doc ) {
			if ( 'active' !== ( $doc['status'] ?? 'active' ) ) {
				continue;
			}

			/*
			 * A surcharge that becomes free over an amount means the FEE stops
			 * applying above it, not that shipping is free. Reading it as a
			 * threshold would promise free shipping on the cart of a store that
			 * never offers it — made to every shopper, kept for none.
			 */
			if ( ! empty( ( (array) ( $doc['behavior'] ?? array() ) )['surcharge'] ) ) {
				continue;
			}
			$cost = (array) ( $doc['cost'] ?? array() );

			$free_over = $cost['free_over'] ?? null;
			if ( null !== $free_over && '' !== $free_over ) {
				$candidates[] = (float) $free_over;
			}

			// A flat-0 rule gated only by a single subtotal condition IS a threshold.
			$conditions = array_values( (array) ( $doc['conditions'] ?? array() ) );
			if (
				'flat' === ( $cost['type'] ?? 'flat' )
				&& 0.0 === (float) ( $cost['amount'] ?? -1 )
				&& 1 === count( $conditions )
			) {
				$condition = (array) $conditions[0];
				if (
					'cart_subtotal' === ( $condition['type'] ?? '' )
					&& in_array( $condition['operator'] ?? '', array( 'at_least', 'over' ), true )
					&& ! is_array( $condition['value'] ?? null )
				) {
					$candidates[] = (float) $condition['value'];
				}
			}
		}

		return array() === $candidates ? null : min( $candidates );
	}
}
