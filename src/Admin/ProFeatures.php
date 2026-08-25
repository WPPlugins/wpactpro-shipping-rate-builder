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
			array(
				'key'         => 'customer_role',
				'label'       => __( 'Customer role', 'wpactpro-shipping-rate-builder' ),
				'description' => __( 'Different rates for wholesale or B2B buyers.', 'wpactpro-shipping-rate-builder' ),
				'upgrade_url' => self::upgrade_url(),
			),
			array(
				'key'         => 'date_window',
				'label'       => __( 'Date window', 'wpactpro-shipping-rate-builder' ),
				'description' => __( 'Seasonal, holiday or weekend-only rates.', 'wpactpro-shipping-rate-builder' ),
				'upgrade_url' => self::upgrade_url(),
			),
			array(
				'key'         => 'day_of_week',
				'label'       => __( 'Day of week', 'wpactpro-shipping-rate-builder' ),
				'description' => __( 'Charge differently on chosen days.', 'wpactpro-shipping-rate-builder' ),
				'upgrade_url' => self::upgrade_url(),
			),
			array(
				'key'         => 'coupon_applied',
				'label'       => __( 'Coupon applied', 'wpactpro-shipping-rate-builder' ),
				'description' => __( 'Tie free shipping to a promo code.', 'wpactpro-shipping-rate-builder' ),
				'upgrade_url' => self::upgrade_url(),
			),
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

	/**
	 * Manifest entries that are not already provided by a registered type.
	 *
	 * @param array<string, array> $schemas Registered condition schemas.
	 * @return array<int, array{ key: string, label: string, description: string, upgrade_url: string }>
	 */
	public static function visible( array $schemas ): array {
		return array_values(
			array_filter(
				self::all(),
				static function ( array $feature ) use ( $schemas ) {
					return ! isset( $schemas[ $feature['key'] ] );
				}
			)
		);
	}
}
