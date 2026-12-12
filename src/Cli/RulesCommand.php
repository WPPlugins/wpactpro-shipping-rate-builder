<?php
namespace WPActpro\ShippingRules\Cli;

use WPActpro\ShippingRules\Framework\Container;

/**
 * `wp wpactpro-sr rules …` — list/create/delete rules. The M1 management
 * surface until the React admin arrives in M2.
 */
final class RulesCommand {
	private Container $container;

	public function __construct( Container $container ) {
		$this->container = $container;
	}

	/**
	 * Lists active rules.
	 *
	 * ## EXAMPLES
	 *
	 *     wp wpactpro-sr rules list
	 *
	 * @subcommand list
	 */
	public function list_rules(): void {
		$rows = array();
		foreach ( $this->container->get( 'repository' )->get_active_rules() as $rule ) {
			$rows[] = array(
				'id'       => $rule->id(),
				'title'    => $rule->title(),
				'priority' => $rule->priority(),
				'label'    => $rule->label(),
			);
		}
		\WP_CLI\Utils\format_items( 'table', $rows, array( 'id', 'title', 'priority', 'label' ) );
	}

	/**
	 * Creates a rule from a JSON document.
	 *
	 * ## OPTIONS
	 *
	 * <json>
	 * : Rule document as JSON.
	 *
	 * ## EXAMPLES
	 *
	 *     wp wpactpro-sr rules create '{"title":"Flat 10","conditions":[],"cost":{"type":"flat","amount":10}}'
	 */
	public function create( array $args ): void {
		$doc = json_decode( $args[0], true );
		if ( ! is_array( $doc ) ) {
			\WP_CLI::error( __( 'Invalid JSON document.', 'wpactpro-shipping-rate-builder' ) );
		}
		$doc = array_merge(
			array(
				'status'     => 'active',
				'priority'   => 10,
				'zone_scope' => 'all',
				'conditions' => array(),
				'display'    => array(),
				'behavior'   => array(),
			),
			$doc
		);
		if ( ! is_array( $doc['cost'] ?? null ) ) {
			\WP_CLI::error( __( 'Document must include a cost object, e.g. {"type":"flat","amount":10}.', 'wpactpro-shipping-rate-builder' ) );
		}

		// The same checks the REST API runs, so the CLI cannot store a rule
		// the builder would refuse (a negative weight, an empty category list).
		$result = $this->container->get( 'sanitizer' )->sanitize( $doc );
		if ( array() !== $result['errors'] ) {
			foreach ( $result['errors'] as $path => $message ) {
				\WP_CLI::warning( $path . ': ' . $message );
			}
			\WP_CLI::error( __( 'The rule was not created.', 'wpactpro-shipping-rate-builder' ) );
		}
		$id = $this->container->get( 'repository' )->insert( $result['document'] );
		\WP_CLI::success( sprintf( /* translators: %d: rule id. */ __( 'Rule %d created.', 'wpactpro-shipping-rate-builder' ), $id ) );
	}

	/**
	 * Deletes a rule.
	 *
	 * ## OPTIONS
	 *
	 * <id>
	 * : Rule ID.
	 *
	 * ## EXAMPLES
	 *
	 *     wp wpactpro-sr rules delete 3
	 */
	public function delete( array $args ): void {
		$this->container->get( 'repository' )->delete( (int) $args[0] );
		\WP_CLI::success( __( 'Deleted.', 'wpactpro-shipping-rate-builder' ) );
	}
}
