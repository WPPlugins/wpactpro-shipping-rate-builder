<?php
namespace WPActpro\ShippingRules\Database;

/**
 * Versioned install/upgrade behind an NX-style lock so concurrent admin
 * requests can't double-run (doc 08).
 */
final class Migrator {
	public function maybe_install(): void {
		$installed = (int) get_option( 'wpactpro_sr_db_version', 0 );
		if ( $installed >= Schema::DB_VERSION ) {
			return;
		}
		if ( ! add_option( 'wpactpro_sr_migrating', time(), '', false ) ) {
			return;
		}
		try {
			global $wpdb;
			require_once ABSPATH . 'wp-admin/includes/upgrade.php';
			dbDelta( Schema::create_sql( $wpdb ) );
			update_option( 'wpactpro_sr_db_version', Schema::DB_VERSION, false );
		} finally {
			delete_option( 'wpactpro_sr_migrating' );
		}
	}
}
