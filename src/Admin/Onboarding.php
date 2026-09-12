<?php
namespace WPActpro\ShippingRules\Admin;

/**
 * Onboarding-lite: one transient-guarded redirect to our page after
 * activation, where the goal-first empty state takes over (doc 11). Never
 * fires on bulk/network activation.
 */
final class Onboarding {
	public const TRANSIENT = 'wpactpro_sr_activation_redirect';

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

		set_transient( self::TRANSIENT, 1, 30 );
	}

	public function register(): void {
		add_action( 'admin_init', array( $this, 'maybe_redirect' ) );
	}

	public function maybe_redirect(): void {
		if ( ! get_transient( self::TRANSIENT ) ) {
			return;
		}
		delete_transient( self::TRANSIENT );
		if (
			wp_doing_ajax()
			|| is_network_admin()
			|| isset( $_GET['activate-multi'] ) // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only guard.
			|| ! current_user_can( 'manage_woocommerce' )
		) {
			return;
		}
		// Menu::SLUG rather than a re-typed literal — see the constant's note.
		wp_safe_redirect( admin_url( 'admin.php?page=' . Menu::SLUG ) );
		exit;
	}
}
