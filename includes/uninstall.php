<?php
/**
 * Uninstall cleanup.
 *
 * This used to live in a root uninstall.php. It does not any more, because
 * WordPress runs EITHER uninstall.php OR the registered uninstall hooks —
 * never both. uninstall_plugin() checks for the file first and returns as soon
 * as it has included it, so with the file present Freemius's own uninstall
 * handler never ran: its account data stayed behind and its API never learned
 * the plugin had been removed.
 *
 * The logic is registered two ways, because not every build ships Freemius:
 *
 *   Freemius builds   wpactpro_sr_fs()->add_action( 'after_uninstall', … )
 *   otherwise         register_uninstall_hook(), there being no SDK to hook
 *
 * Only one ever fires, so the cleanup cannot run twice — and it is idempotent
 * anyway. Mirrors includes/edfw-uninstall.php in the Estimated Delivery Date
 * plugin, deliberately: same problem, same shape, one thing to remember.
 *
 * @package WPActpro\ShippingRules
 */

defined( 'ABSPATH' ) || exit;

if ( ! function_exists( 'wpactpro_sr_run_uninstall' ) ) {

	/**
	 * Remove everything this plugin stored, but only if the merchant asked.
	 *
	 * Off by default: uninstalling to troubleshoot, or to move host, must not
	 * silently destroy a carefully built rule set. The opt-in lives under
	 * Settings → "Remove all plugin data when the plugin is deleted".
	 *
	 * @since 1.1.0
	 */
	function wpactpro_sr_run_uninstall() {
		$settings = (array) get_option( 'wpactpro_sr_settings', array() );

		if ( empty( $settings['delete_data'] ) ) {
			return;
		}

		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.DirectDatabaseQuery.SchemaChange -- One-off table drop on uninstall; no caching applies and dbDelta cannot drop.
		$wpdb->query( "DROP TABLE IF EXISTS {$wpdb->prefix}wpactpro_sr_rules" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- $wpdb->prefix is not user input.

		delete_option( 'wpactpro_sr_settings' );
		delete_option( 'wpactpro_sr_db_version' );
		delete_option( 'wpactpro_sr_sample_seeded' );
		delete_option( 'wpactpro_sr_i18n_strings' );
	}
}

/*
 * Freemius owns the uninstall lifecycle when it is present, so its handler runs
 * and ours is invoked from it. Without the SDK, fall back to WordPress's own
 * registration.
 */
if ( function_exists( 'wpactpro_sr_fs' ) ) {
	wpactpro_sr_fs()->add_action( 'after_uninstall', 'wpactpro_sr_run_uninstall' );
} else {
	register_uninstall_hook( WPACTPRO_SR_FILE, 'wpactpro_sr_run_uninstall' );
}
