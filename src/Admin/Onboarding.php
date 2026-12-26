<?php
namespace WPActpro\ShippingRules\Admin;

use WPActpro\ShippingRules\Database\RuleRepository;

/**
 * First-run setup on activation: the rules table, and one sample rule so the
 * merchant's first visit shows a working example to read and edit rather than
 * an empty list.
 *
 * There is deliberately no redirect after activation — the WooCommerce
 * Marketplace does not allow one. The Plugins row's Settings link is the way in.
 */
final class Onboarding {
	/** Set once the sample has been offered, so it never comes back after deletion. */
	public const SAMPLE_OPTION = 'wpactpro_sr_sample_seeded';

	public static function on_activation(): void {
		/*
		 * Create the rules table here, not only on admin_init.
		 *
		 * The migrator is also hooked to admin_init, which covers every normal
		 * install because an admin loads a wp-admin screen almost immediately.
		 * It does NOT cover a site provisioned entirely by WP-CLI or another
		 * headless flow: the plugin is active, no admin request ever happens,
		 * the table does not exist, and every repository insert silently
		 * returns 0 while the storefront shows no rates at all.
		 *
		 * maybe_install() is version-guarded and idempotent, so running it in
		 * both places costs nothing.
		 */
		( new \WPActpro\ShippingRules\Database\Migrator() )->maybe_install();

		global $wpdb;
		self::maybe_seed_sample( new RuleRepository( $wpdb ) );
	}

	/**
	 * Add the sample rule on a store's first activation, if it has no rules.
	 *
	 * Inactive: activating a plugin must not change what customers pay. The
	 * merchant reads it, adjusts the amount, and switches it on.
	 *
	 * Guarded by an option rather than by "no rules exist", so deleting the
	 * sample and later reactivating the plugin does not bring it back.
	 */
	public static function maybe_seed_sample( RuleRepository $repository ): void {
		if ( get_option( self::SAMPLE_OPTION ) ) {
			return;
		}
		update_option( self::SAMPLE_OPTION, 1, false );

		if ( array() !== $repository->get_all() ) {
			return;
		}

		$repository->insert( self::sample_rule() );
	}

	/**
	 * Mirrors the "Free shipping over an amount" goal card in the builder.
	 *
	 * Written in the current document shape (schema 2), exactly as
	 * RuleDocumentSanitizer would store it, so the stored sample is
	 * indistinguishable from a rule the merchant saved.
	 */
	public static function sample_rule(): array {
		return array(
			'title'            => __( 'Sample: Free shipping over 100', 'wpactpro-shipping-rate-builder' ),
			'status'           => 'inactive',
			'priority'         => 10,
			'zone_scope'       => 'all',
			'zones'            => array(),
			'condition_groups' => array(
				array(
					'conditions' => array(
						array(
							'type'     => 'cart_subtotal',
							'operator' => 'at_least',
							'value'    => 100,
						),
					),
				),
			),
			'cost'             => array(
				'type'           => 'flat',
				'amount'         => 0,
				'per_item_extra' => 0,
				'free_over'      => null,
				'tiers'          => array(),
			),
			'display'          => array(
				'label'         => __( 'Free shipping', 'wpactpro-shipping-rate-builder' ),
				'description'   => '',
				'delivery_time' => '',
			),
			'behavior'         => array(
				'hide_others' => false,
				'surcharge'   => false,
			),
			'schema_version'   => 2,
		);
	}
}
