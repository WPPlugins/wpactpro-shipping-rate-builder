<?php
namespace WPActpro\ShippingRules\Database;

/**
 * Table definition. Rule content lives in one canonical JSON `document` column
 * (doc 08 consolidated); `status` + `priority` are indexed scalars because they
 * drive the hot-path query.
 */
final class Schema {
	public const DB_VERSION = 1;

	/** @param object $wpdb */
	public static function table( $wpdb ): string {
		return $wpdb->prefix . 'wpactpro_sr_rules';
	}

	/** @param object $wpdb */
	public static function create_sql( $wpdb ): string {
		$table   = self::table( $wpdb );
		$charset = method_exists( $wpdb, 'get_charset_collate' ) ? $wpdb->get_charset_collate() : '';
		return "CREATE TABLE {$table} (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			status VARCHAR(20) NOT NULL DEFAULT 'active',
			priority INT NOT NULL DEFAULT 10,
			document LONGTEXT NULL,
			schema_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,
			date_created DATETIME NOT NULL,
			date_modified DATETIME NOT NULL,
			PRIMARY KEY  (id),
			KEY status_priority (status, priority)
		) {$charset};";
	}
}
