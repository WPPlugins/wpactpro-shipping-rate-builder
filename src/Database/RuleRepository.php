<?php
namespace WPActpro\ShippingRules\Database;

use WPActpro\ShippingRules\Domain\InvalidRuleConfig;
use WPActpro\ShippingRules\Domain\Rule;

/**
 * The only place SQL for rules lives. One indexed query on the hot path,
 * served from the object cache; every write invalidates (doc 13).
 */
final class RuleRepository {
	public const CACHE_GROUP = 'wpactpro_sr';

	/** @var object wpdb-compatible */
	private $wpdb;

	private string $last_query = '';

	/** @param object $wpdb */
	public function __construct( $wpdb ) {
		$this->wpdb = $wpdb;
	}

	private function table(): string {
		return Schema::table( $this->wpdb );
	}

	public function last_query(): string {
		return $this->last_query;
	}

	/** @return Rule[] ordered by priority ASC. Corrupt rows are skipped, never fatal. */
	public function get_active_rules(): array {
		$cached = wp_cache_get( 'active_rules', self::CACHE_GROUP );
		if ( is_array( $cached ) ) {
			return $cached;
		}
		$this->last_query = $this->wpdb->prepare( "SELECT id, document FROM %i WHERE status = 'active' ORDER BY priority ASC, id ASC", $this->table() );
		$rows             = (array) $this->wpdb->get_results( $this->last_query, ARRAY_A ); // phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter -- prepared above with %i/%d placeholders.

		$rules = array();
		foreach ( $rows as $row ) {
			$doc = json_decode( (string) ( $row['document'] ?? '' ), true );
			if ( ! is_array( $doc ) ) {
				continue;
			}
			try {
				$rules[] = Rule::from_document( (int) $row['id'], $doc );
			} catch ( InvalidRuleConfig $e ) {
				continue;
			}
		}
		wp_cache_set( 'active_rules', $rules, self::CACHE_GROUP );
		return $rules;
	}

	/**
	 * Every row including inactive, ordered by priority. Corrupt documents come
	 * back with document:null so the dashboard can flag "needs attention".
	 *
	 * @return array<int, array{id:int, status:string, priority:int, document:?array}>
	 */
	public function get_all(): array {
		$rows = (array) $this->wpdb->get_results( $this->wpdb->prepare( 'SELECT id, status, priority, document FROM %i ORDER BY priority ASC, id ASC', $this->table() ), ARRAY_A ); // phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter -- prepared inline with %i placeholder.
		return array_map( array( $this, 'row_shape' ), $rows );
	}

	/** @return array{id:int, status:string, priority:int, document:?array}|null */
	public function find( int $id ): ?array {
		$row = $this->wpdb->get_row( $this->wpdb->prepare( 'SELECT id, status, priority, document FROM %i WHERE id = %d', $this->table(), $id ), ARRAY_A ); // phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter -- prepared inline with %i/%d placeholders.
		return null === $row ? null : $this->row_shape( (array) $row );
	}

	public function update( int $id, array $document ): bool {
		/*
		 * `priority` is deliberately absent from this update.
		 *
		 * The column is the row order and it belongs to reorder(), which writes
		 * 1..N from the merchant's drag. The document carries a `priority` key
		 * too, defaulted to 10 by the sanitizer, and the builder never sends it
		 * back — so writing it here reset every saved rule to 10 and dropped it
		 * below everything that had been dragged into place. Editing the top
		 * rule silently demoted it, which for a first-match-wins engine changes
		 * which rate a shopper is charged.
		 */
		$result = (bool) $this->wpdb->update(
			$this->table(),
			array(
				'status'         => ( $document['status'] ?? 'active' ) === 'inactive' ? 'inactive' : 'active',
				'document'       => wp_json_encode( $document ),
				'schema_version' => (int) ( $document['schema_version'] ?? 1 ),
				'date_modified'  => current_time( 'mysql', true ),
			),
			array( 'id' => $id )
		);
		$this->flush_cache();
		return $result;
	}

	public function set_status( int $id, string $status ): bool {
		$row = $this->find( $id );
		if ( null === $row || null === $row['document'] ) {
			return false;
		}
		$document           = $row['document'];
		$document['status'] = 'inactive' === $status ? 'inactive' : 'active';
		return $this->update( $id, $document );
	}

	/** @param int[] $ordered_ids Priority = position (1-based). */
	public function reorder( array $ordered_ids ): void {
		foreach ( array_values( $ordered_ids ) as $index => $id ) {
			$this->wpdb->update(
				$this->table(),
				array( 'priority' => $index + 1 ),
				array( 'id' => (int) $id )
			);
		}
		$this->flush_cache();
	}

	public function duplicate( int $id ): ?int {
		$row = $this->find( $id );
		if ( null === $row || null === $row['document'] ) {
			return null;
		}
		$document           = $row['document'];
		$document['title']  = trim( (string) ( $document['title'] ?? '' ) ) . ' (copy)';
		$document['status'] = 'inactive';
		return $this->insert( $document );
	}

	/** @param array $row Raw DB row. */
	private function row_shape( array $row ): array {
		$doc = json_decode( (string) ( $row['document'] ?? '' ), true );
		return array(
			'id'       => (int) $row['id'],
			'status'   => (string) $row['status'],
			'priority' => (int) $row['priority'],
			'document' => is_array( $doc ) ? $doc : null,
		);
	}

	/**
	 * One past the last row, so a new rule appears at the bottom of the list.
	 *
	 * The old fixed default of 10 put a new rule in the middle as soon as a
	 * store had more than ten rules and had dragged them into 1..N order.
	 */
	private function next_priority(): int {
		$max = $this->wpdb->get_var( $this->wpdb->prepare( 'SELECT MAX(priority) FROM %i', $this->table() ) ); // phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter -- prepared inline with an %i placeholder.

		return null === $max ? 1 : (int) $max + 1;
	}

	public function insert( array $document ): int {
		$now = current_time( 'mysql', true );
		$this->wpdb->insert(
			$this->table(),
			array(
				'status'         => ( $document['status'] ?? 'active' ) === 'inactive' ? 'inactive' : 'active',
				'priority'       => $this->next_priority(),
				'document'       => wp_json_encode( $document ),
				'schema_version' => (int) ( $document['schema_version'] ?? 1 ),
				'date_created'   => $now,
				'date_modified'  => $now,
			),
			array( '%s', '%d', '%s', '%d', '%s', '%s' )
		);
		// Capture BEFORE flush_cache(): its wpactpro_sr_rules_changed action may
		// perform other inserts (e.g. WC cache-version options), which would
		// overwrite $wpdb->insert_id with the wrong row's id.
		$id = (int) $this->wpdb->insert_id;
		$this->flush_cache();
		return $id;
	}

	public function delete( int $id ): bool {
		$result = (bool) $this->wpdb->delete( $this->table(), array( 'id' => $id ) );
		$this->flush_cache();
		return $result;
	}

	public function flush_cache(): void {
		wp_cache_delete( 'active_rules', self::CACHE_GROUP );

		/**
		 * Fires after any rule write. WooCommerce caches calculated package
		 * rates against a hash that knows nothing about our rules table, so
		 * integrations must use this to invalidate stale shipping rates.
		 *
		 * @since 0.3.0
		 */
		do_action( 'wpactpro_sr_rules_changed' );
	}
}
