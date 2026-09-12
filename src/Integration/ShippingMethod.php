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
		$this->method_title       = __( 'Shipping Rate Builder', 'wpactpro-shipping-rate-builder' );
		$this->method_description = __( 'Rates produced by your Shipping Rate Builder rules.', 'wpactpro-shipping-rate-builder' );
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

		$ctx    = $services->get( 'context_factory' )->from_package( $package );
		$result = $services->get( 'engine' )->evaluate( $rules, $ctx );

		/**
		 * Fires after the rules have been evaluated for a package.
		 *
		 * The trace carries, per rule, whether it matched and — when it did not —
		 * which condition failed. Free core computes this on every calculation
		 * and otherwise discards it; the premium decisions log listens here.
		 *
		 * @since 1.4.0
		 *
		 * @param \WPActpro\ShippingRules\Domain\EvaluationTrace $result  Per-rule reasoning.
		 * @param array                                          $package The shipping package.
		 */
		do_action( 'wpactpro_sr_rules_evaluated', $result, $package );

		$resolved = $services->get( 'resolution' )->resolve( $result->matched() );

		/*
		 * Surcharges add to every surviving rate rather than competing with
		 * them. Applied after resolution, deliberately: resolution chooses
		 * between options, and a handling fee is not an option. Summing them
		 * into the same list would turn "Standard 5, Express 15, handling 2"
		 * into one rate of 22 instead of two rates of 7 and 17.
		 *
		 * A surcharge with no rate to attach to charges nobody: it is a
		 * component of a price, so with no price there is nothing to add to.
		 */
		$surcharge = 0.0;
		foreach ( $result->surcharges() as $extra ) {
			$surcharge += (float) $extra['cost'];
		}

		foreach ( $resolved as $match ) {
			$rule = $match['rule'];
			$this->add_rate(
				array(
					'id'      => 'wpactpro_sr:' . $rule->id(),
					'label'   => $rule->label(),
					'cost'    => $match['cost'] + $surcharge,
					'package' => $package,
				)
			);
			if ( $rule->hides_others() ) {
				RatesFilter::flag_hide_others( $package );
			}
		}
	}
}
