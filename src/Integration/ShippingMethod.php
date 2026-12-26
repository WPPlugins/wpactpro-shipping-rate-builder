<?php
namespace WPActpro\ShippingRules\Integration;

use WPActpro\ShippingRules\Plugin;

/**
 * The single registered method (ADR-004): receives every package, filters
 * rules by the package's matched zone, emits zero or more rates with stable
 * per-rule rate IDs (wpactpro_sr:{rule_id}).
 */
final class ShippingMethod extends \WC_Shipping_Method {
	/**
	 * Hidden rate meta naming the rule behind a rate.
	 *
	 * The order's shipping line keeps only the method id (`wpactpro_sr`), not
	 * the rate id, so this meta is the order's only record of which rule the
	 * shopper chose. WooCommerce copies rate meta onto the line in
	 * WC_Checkout::create_order_shipping_lines(), which the classic checkout
	 * and the Store API both use. The leading underscore keeps it out of the
	 * order screen and emails.
	 */
	public const RULE_META = '_wpactpro_sr_rule_id';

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
			$rule    = $match['rule'];
			$rate_id = 'wpactpro_sr:' . $rule->id();
			$this->add_rate(
				array(
					'id'        => $rate_id,
					'label'     => $rule->label(),
					'cost'      => $match['cost'] + $surcharge,
					'package'   => $package,
					'meta_data' => array( self::RULE_META => $rule->id() ),
				)
			);
			$this->set_rate_details( $rate_id, $rule );
			if ( $rule->hides_others() ) {
				RatesFilter::flag_hide_others( $package );
			}
		}
	}

	/**
	 * Hands the rule's delivery time and description to WooCommerce's own rate
	 * fields (9.2+), which the block checkout shows natively. add_rate() takes
	 * no arguments for them, so they are set on the rate it created. The classic
	 * checkout prints them through Frontend\RateDetails.
	 *
	 * @param string                              $rate_id Rate ID passed to add_rate().
	 * @param \WPActpro\ShippingRules\Domain\Rule $rule    The rule behind it.
	 */
	private function set_rate_details( string $rate_id, $rule ): void {
		$rate = $this->rates[ $rate_id ] ?? null;
		if ( ! $rate instanceof \WC_Shipping_Rate || ! method_exists( $rate, 'set_delivery_time' ) ) {
			return;
		}
		$rate->set_description( $rule->description() );
		$rate->set_delivery_time( $rule->delivery_time() );
	}
}
