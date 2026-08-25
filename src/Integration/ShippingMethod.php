<?php
namespace WPActpro\ShippingRules\Integration;

use WPActpro\ShippingRules\Plugin;

/**
 * The single registered method (ADR-004): receives every package, filters
 * rules by the package's matched zone, emits zero or more rates with stable
 * per-rule rate IDs (wpactpro_sr:{rule_id}).
 */
final class ShippingMethod extends \WC_Shipping_Method {
	public function __construct( $instance_id = 0 ) {
		$this->id                 = 'wpactpro_sr';
		$this->instance_id        = absint( $instance_id );
		$this->method_title       = __( 'Shipping Rules (WPActpro)', 'wpactpro-shipping-rate-builder' );
		$this->method_description = __( 'Rates produced by your WPActpro shipping rules.', 'wpactpro-shipping-rate-builder' );
		$this->enabled            = 'yes';
		$this->title              = $this->method_title;
		// Global method (ADR-004): runs for every package and filters rules by
		// the matched zone internally. Deliberately NOT zone-instance based, so
		// it must not declare 'shipping-zones' support.
		$this->supports = array();
	}

	public function calculate_shipping( $package = array() ) {
		$services = Plugin::instance()->container();
		$zone     = \WC_Shipping_Zones::get_zone_matching_package( $package );
		$zone_id  = $zone ? (int) $zone->get_id() : 0;

		$rules = array();
		foreach ( $services->get( 'repository' )->get_active_rules() as $rule ) {
			if ( $rule->applies_to_zone( $zone_id ) ) {
				$rules[] = $rule;
			}
		}
		if ( array() === $rules ) {
			return;
		}

		$ctx      = $services->get( 'context_factory' )->from_package( $package );
		$result   = $services->get( 'engine' )->evaluate( $rules, $ctx );
		$resolved = $services->get( 'resolution' )->resolve( $result->matched() );

		foreach ( $resolved as $match ) {
			$rule = $match['rule'];
			$this->add_rate(
				array(
					'id'      => 'wpactpro_sr:' . $rule->id(),
					'label'   => $rule->label(),
					'cost'    => $match['cost'],
					'package' => $package,
				)
			);
			if ( $rule->hides_others() ) {
				RatesFilter::flag_hide_others( $package );
			}
		}
	}
}
