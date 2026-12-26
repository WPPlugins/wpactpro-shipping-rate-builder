<?php
namespace WPActpro\ShippingRules\Admin;

/**
 * Marketing manifest for premium features — data only.
 *
 * Deliberately contains no ConditionType, no schema and no matching logic. The
 * free build advertises what Pro adds; it never contains Pro behaviour. Keep it
 * that way: the release build's strip verification depends on it.
 */
final class ProFeatures {
	/**
	 * Where the upsell links to.
	 *
	 * Freemius owns the checkout, so ask it first — that URL carries the plan
	 * and the install's own context, and it stays right if pricing or the
	 * storefront moves. The constant is only the fallback for a build with no
	 * SDK on disk, and it was one of the reasons the first version of this
	 * strip was pulled from the wordpress.org submission: a hardcoded external
	 * link in a free plugin reads as advertising rather than as an upgrade path.
	 */
	private const UPGRADE_URL = 'https://wpactpro.com/shipping-rate-builder/';

	private static function upgrade_url(): string {
		if ( ! function_exists( 'wpactpro_sr_fs' ) ) {
			return self::UPGRADE_URL;
		}

		/*
		 * Defensive on purpose. This runs while building the /meta payload the
		 * admin app cannot start without, and the SDK's state here depends on
		 * whether the site has opted in — which is outside this plugin's
		 * control. An exception, or a blank string, would take the whole rule
		 * builder down to sell an upgrade link. The constant is always a
		 * working fallback.
		 */
		try {
			$fs = wpactpro_sr_fs();
			if ( $fs && is_callable( array( $fs, 'get_upgrade_url' ) ) ) {
				$url = (string) $fs->get_upgrade_url();
				if ( '' !== $url ) {
					return $url;
				}
			}
		} catch ( \Throwable $e ) {
			return self::UPGRADE_URL;
		}

		return self::UPGRADE_URL;
	}

	/** @return array<int, array{ key: string, label: string, description: string, upgrade_url: string }> */
	public static function all(): array {
		$features = array(
			// Conditions — new ways to target a rule.
			self::condition( 'customer_role', __( 'Customer role', 'wpactpro-shipping-rate-builder' ), __( 'Different rates for wholesale or B2B buyers.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'contains_variation', __( 'Cart contains variation', 'wpactpro-shipping-rate-builder' ), __( 'Target one exact variation, like the XL blue hoodie.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'contains_attribute', __( 'Cart contains attribute', 'wpactpro-shipping-rate-builder' ), __( 'Target an attribute value across every product, like Size: XL.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'category_subtotal', __( 'Category subtotal', 'wpactpro-shipping-rate-builder' ), __( 'A threshold on part of the cart — e.g. free shipping once one category reaches an amount.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'specific_customer', __( 'Specific customer', 'wpactpro-shipping-rate-builder' ), __( 'One named account’s own negotiated rate.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'postcode_matches', __( 'Destination postcode', 'wpactpro-shipping-rate-builder' ), __( 'Charge differently inside one zone — wildcards and ranges.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'city_matches', __( 'Destination city', 'wpactpro-shipping-rate-builder' ), __( 'Target a city without building a second zone.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'dimensional_weight', __( 'Dimensional weight', 'wpactpro-shipping-rate-builder' ), __( 'Price bulky-but-light parcels the way couriers bill them.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'cart_volume', __( 'Cart volume', 'wpactpro-shipping-rate-builder' ), __( 'Total length × width × height across the cart.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'max_dimension', __( 'Longest side in cart', 'wpactpro-shipping-rate-builder' ), __( 'Oversize surcharges on a single long item.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'date_window', __( 'Date range', 'wpactpro-shipping-rate-builder' ), __( 'Seasonal, holiday or weekend-only rates.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'day_of_week', __( 'Day of week', 'wpactpro-shipping-rate-builder' ), __( 'Charge differently on chosen days.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'time_window', __( 'Time of day', 'wpactpro-shipping-rate-builder' ), __( 'Cut-off times, in your store’s timezone.', 'wpactpro-shipping-rate-builder' ) ),
			self::condition( 'coupon_applied', __( 'Coupon applied', 'wpactpro-shipping-rate-builder' ), __( 'Tie free shipping to a promo code.', 'wpactpro-shipping-rate-builder' ) ),

			/*
			 * Everything Pro adds that is NOT a condition. These are gated on a
			 * capability rather than a registered condition type, because they
			 * have no schema to look for — advertising them by key alone would
			 * keep showing them to a customer who already owns them.
			 */
			self::workflow( 'decisions_log', __( 'Shipping decisions log', 'wpactpro-shipping-rate-builder' ), __( 'See on any order which rule set the rate, and why the others did not.', 'wpactpro-shipping-rate-builder' ) ),
			self::workflow( 'shadow_mode', __( 'Shadow mode', 'wpactpro-shipping-rate-builder' ), __( 'Test a price change against real traffic without charging anyone.', 'wpactpro-shipping-rate-builder' ) ),
			self::workflow( 'dimensional_cost', __( 'Billable weight pricing', 'wpactpro-shipping-rate-builder' ), __( 'Charge by the larger of actual and dimensional weight, the way couriers bill.', 'wpactpro-shipping-rate-builder' ) ),
			self::workflow( 'surcharge_rules', __( 'Surcharge rules', 'wpactpro-shipping-rate-builder' ), __( 'Add a handling fee on top of every rate instead of competing with them.', 'wpactpro-shipping-rate-builder' ) ),
			self::workflow( 'rule_warnings', __( 'Rule warnings', 'wpactpro-shipping-rate-builder' ), __( 'Told when a rule can never apply, or points at a deleted zone.', 'wpactpro-shipping-rate-builder' ) ),
			self::workflow( 'condition_groups', __( 'OR condition groups', 'wpactpro-shipping-rate-builder' ), __( 'One rule that matches several different carts.', 'wpactpro-shipping-rate-builder' ) ),
		);

		/**
		 * Filter the premium features advertised in the free build.
		 *
		 * The premium build returns an empty array — a paying customer is not a
		 * marketing target.
		 *
		 * @since 1.1.0
		 * @param array<int, array{ key: string, label: string, description: string, upgrade_url: string }> $features
		 */
		return (array) apply_filters( 'wpactpro_sr_pro_features', $features );
	}

	/** A condition type, hidden once that type is registered. */
	private static function condition( string $key, string $label, string $description ): array {
		return array(
			'key'         => $key,
			'group'       => 'conditions',
			'label'       => $label,
			'description' => $description,
			'upgrade_url' => self::upgrade_url(),
		);
	}

	/** A non-condition feature, hidden once its capability is on. */
	private static function workflow( string $capability, string $label, string $description ): array {
		return array(
			'key'         => $capability,
			'capability'  => $capability,
			'group'       => 'workflow',
			'label'       => $label,
			'description' => $description,
			'upgrade_url' => self::upgrade_url(),
		);
	}

	/**
	 * Manifest entries the site does not already have.
	 *
	 * Two tests, because Pro adds two kinds of thing. A condition is present
	 * when its type is registered; everything else is present when its
	 * capability is on. Filtering only on schemas — as this did while every
	 * premium feature was a condition — would advertise the decisions log and
	 * shadow mode to the customer who bought them.
	 *
	 * @param array<string, array> $schemas      Registered condition schemas.
	 * @param array<string, bool>  $capabilities Enabled capability flags.
	 * @return array<int, array>
	 */
	public static function visible( array $schemas, array $capabilities = array() ): array {
		return array_values(
			array_filter(
				self::all(),
				static function ( array $feature ) use ( $schemas, $capabilities ) {
					if ( isset( $feature['capability'] ) ) {
						return empty( $capabilities[ $feature['capability'] ] );
					}

					return ! isset( $schemas[ $feature['key'] ] );
				}
			)
		);
	}
}
