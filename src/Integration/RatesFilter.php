<?php
namespace WPActpro\ShippingRules\Integration;

/**
 * hide_other_methods behavior. Guard (doc 15): hiding may never produce an
 * empty rate list — if no rate from this plugin survived, other methods stay.
 */
final class RatesFilter {
	/** @var array<string, bool> package-hash → hide flag for this request. */
	private static array $flags = array();

	public static function flag_hide_others( array $package ): void {
		self::$flags[ self::hash( $package ) ] = true;
	}

	private static function hash( array $package ): string {
		return md5(
			wp_json_encode(
				array(
					$package['destination'] ?? array(),
					array_keys( (array) ( $package['contents'] ?? array() ) ),
				)
			)
		);
	}

	/**
	 * Hooked on woocommerce_package_rates.
	 *
	 * @param array $rates   Rate id => WC_Shipping_Rate.
	 * @param array $package The package being calculated.
	 */
	public function filter( array $rates, array $package ): array {
		if ( empty( self::$flags[ self::hash( $package ) ] ) ) {
			return $rates;
		}
		$ours = array_filter(
			$rates,
			static function ( $rate ) {
				return 0 === strpos( $rate->get_id(), 'wpactpro_sr:' );
			}
		);
		return array() !== $ours ? $ours : $rates;
	}
}
