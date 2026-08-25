<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * The single place comparison semantics live. One natural-language operator per
 * condition (doc 11 legacy lesson) — no double-dropdown operator pairs.
 */
final class Operators {
	public const NUMERIC = array( 'over', 'under', 'at_least', 'at_most', 'between' );
	public const SET     = array( 'in', 'not_in' );

	/**
	 * Compares a cart metric against a configured value.
	 *
	 * @param float                $actual   The metric from the cart.
	 * @param string               $operator One of self::NUMERIC.
	 * @param int|float|array|null $value    Configured value ([min, max] for between).
	 */
	public static function numeric( float $actual, string $operator, $value ): bool {
		switch ( $operator ) {
			case 'over':
				return $actual > (float) $value;
			case 'under':
				return $actual < (float) $value;
			case 'at_least':
				return $actual >= (float) $value;
			case 'at_most':
				return $actual <= (float) $value;
			case 'between':
				if ( ! is_array( $value ) || count( $value ) < 2 ) {
					return false;
				}
				return $actual >= (float) $value[0] && $actual <= (float) $value[1];
			default:
				return false;
		}
	}

	/**
	 * Set membership comparison.
	 *
	 * @param array  $haystack Values present in the cart.
	 * @param string $operator One of self::SET.
	 * @param array  $needles  Values configured on the condition.
	 */
	public static function set( array $haystack, string $operator, array $needles ): bool {
		$intersect = array_intersect( $haystack, $needles );
		switch ( $operator ) {
			case 'in':
				return array() !== $intersect;
			case 'not_in':
				return array() === $intersect;
			default:
				return false;
		}
	}
}
