<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * The single validation/normalization source for rule documents. Consumed by
 * REST, CLI, and (later) import — validation logic is never duplicated (doc 09).
 *
 * sanitize() never throws: it returns the coerced document plus a path-keyed
 * error map; empty errors means valid.
 */
final class RuleDocumentSanitizer {
	private const COST_TYPES   = array( 'flat', 'per_item', 'per_weight', 'percentage' );
	private const TIER_METRICS = array( 'item_quantity', 'cart_weight', 'cart_subtotal' );
	private const MAX_TIERS    = 5;

	/** @var array<string, array> condition key => schema (from the registry). */
	private array $schemas;

	public function __construct( array $schemas ) {
		$this->schemas = $schemas;
	}

	/** @return array{document: array, errors: array<string, string>} */
	public function sanitize( array $input ): array {
		$errors = array();

		$title = trim( (string) ( $input['title'] ?? '' ) );
		if ( '' === $title ) {
			$errors['title'] = __( 'Give the rule a name.', 'wpactpro-shipping-rate-builder' );
		}

		$groups = array();
		foreach ( ConditionGroups::from_document( $input ) as $g => $group ) {
			$conditions = array();
			foreach ( array_values( (array) $group['conditions'] ) as $i => $condition ) {
				$conditions[] = $this->sanitize_condition( (array) $condition, "condition_groups.{$g}.conditions.{$i}", $errors );
			}
			$groups[] = array( 'conditions' => $conditions );
		}
		$groups = $this->drop_vacuous_groups( $groups );

		$document = array(
			'title'            => sanitize_text_field( $title ),

			/*
			 * Three states, not two. 'shadow' evaluates and records but never
			 * charges, so a merchant can try a pricing change against real
			 * traffic before it reaches a customer. Anything unrecognised falls
			 * back to 'active', matching how this document has always treated
			 * unknown input.
			 */
			'status'           => in_array( $input['status'] ?? 'active', array( 'inactive', 'shadow' ), true ) ? (string) $input['status'] : 'active',
			'priority'         => (int) ( $input['priority'] ?? 10 ),
			'zone_scope'       => 'selected' === ( $input['zone_scope'] ?? 'all' ) ? 'selected' : 'all',
			'zones'            => array_values( array_map( 'intval', (array) ( $input['zones'] ?? array() ) ) ),
			'condition_groups' => $groups,
			'cost'             => $this->sanitize_cost( (array) ( $input['cost'] ?? array() ), $errors ),
			'display'          => array(
				'label'       => sanitize_text_field( (string) ( ( $input['display'] ?? array() )['label'] ?? '' ) ),
				'description' => sanitize_text_field( (string) ( ( $input['display'] ?? array() )['description'] ?? '' ) ),
			),
			'behavior'         => array(
				'hide_others' => ! empty( ( $input['behavior'] ?? array() )['hide_others'] ),

				/*
				 * A surcharge is a component of a price rather than a price. It
				 * offers no rate of its own; its cost is added to each rate that
				 * survives resolution.
				 */
				'surcharge'   => ! empty( ( $input['behavior'] ?? array() )['surcharge'] ),
			),
			'schema_version'   => 2,
		);

		return array(
			'document' => $document,
			'errors'   => $errors,
		);
	}

	/**
	 * An empty group matches every cart vacuously — deliberate for a rule
	 * with zero conditions overall (v1 behaviour). But once a rule also
	 * carries a populated group, a leftover empty group (e.g. an "OR group"
	 * added and never filled in) would silently make the whole rule match
	 * everything again, contradicting its own populated conditions. So an
	 * empty group is only ever kept when it is the rule's *only* group.
	 *
	 * @param array<int, array{conditions: array}> $groups The sanitized groups, before the vacuous-group policy is applied.
	 * @return array<int, array{conditions: array}> Always at least one group.
	 */
	private function drop_vacuous_groups( array $groups ): array {
		$populated = array_values(
			array_filter(
				$groups,
				static function ( $group ) {
					return ! empty( $group['conditions'] );
				}
			)
		);

		if ( array() === $populated ) {
			return array( array( 'conditions' => array() ) );
		}

		return $populated;
	}

	private function sanitize_condition( array $condition, string $path, array &$errors ): array {
		$type     = (string) ( $condition['type'] ?? '' );
		$operator = (string) ( $condition['operator'] ?? '' );
		$value    = $condition['value'] ?? null;

		if ( ! isset( $this->schemas[ $type ] ) ) {
			$errors[ "{$path}.type" ] = __( 'Unknown condition type.', 'wpactpro-shipping-rate-builder' );
			return compact( 'type', 'operator', 'value' );
		}
		$schema = $this->schemas[ $type ];
		if ( ! in_array( $operator, (array) $schema['operators'], true ) ) {
			$errors[ "{$path}.operator" ] = __( 'This comparison is not available for the selected condition.', 'wpactpro-shipping-rate-builder' );
		}

		$kind = (string) ( ( $schema['value'] ?? array() )['kind'] ?? 'number' );
		if ( in_array( $kind, array( 'product', 'category' ), true ) ) {
			$value = array_values( array_map( 'intval', (array) $value ) );
		} elseif ( in_array( $kind, array( 'shipping_class', 'multiselect', 'lookup' ), true ) ) {
			$value = array_values( array_map( 'sanitize_text_field', array_map( 'strval', (array) $value ) ) );
		} elseif ( in_array( $kind, array( 'select', 'text' ), true ) ) {
			$value = sanitize_text_field( (string) ( is_array( $value ) ? '' : $value ) );
		} elseif ( in_array( $kind, array( 'date', 'time' ), true ) && 'between' === $operator ) {
			$pair = array_values( (array) $value );
			if ( count( $pair ) < 2 ) {
				$errors[ "{$path}.value" ] = __( 'Enter both a minimum and a maximum.', 'wpactpro-shipping-rate-builder' );
			}
			$value = array(
				sanitize_text_field( (string) ( $pair[0] ?? '' ) ),
				sanitize_text_field( (string) ( $pair[1] ?? '' ) ),
			);
		} elseif ( in_array( $kind, array( 'date', 'time' ), true ) ) {
			$value = sanitize_text_field( (string) ( is_array( $value ) ? '' : $value ) );
		} elseif ( 'between' === $operator ) {
			$pair = array_values( (array) $value );
			if ( count( $pair ) < 2 ) {
				$errors[ "{$path}.value" ] = __( 'Enter both a minimum and a maximum.', 'wpactpro-shipping-rate-builder' );
			}
			$value = array( (float) ( $pair[0] ?? 0 ), (float) ( $pair[1] ?? 0 ) );
		} else {
			$value = (float) ( is_array( $value ) ? 0 : $value );
		}

		return array(
			'type'     => $type,
			'operator' => $operator,
			'value'    => $value,
		);
	}

	private function sanitize_cost( array $cost, array &$errors ): array {
		$type = (string) ( $cost['type'] ?? 'flat' );
		if ( ! in_array( $type, self::COST_TYPES, true ) ) {
			$errors['cost.type'] = __( 'Unknown cost type.', 'wpactpro-shipping-rate-builder' );
			$type                = 'flat';
		}

		$amount = (float) ( $cost['amount'] ?? 0 );
		if ( $amount < 0 ) {
			$errors['cost.amount'] = __( 'The amount can’t be negative.', 'wpactpro-shipping-rate-builder' );
			$amount                = 0.0;
		}

		$free_over = $cost['free_over'] ?? null;
		$free_over = ( null === $free_over || '' === $free_over ) ? null : (float) $free_over;

		$tiers = array_values( (array) ( $cost['tiers'] ?? array() ) );
		if ( count( $tiers ) > self::MAX_TIERS ) {
			$errors['cost.tiers'] = sprintf(
				/* translators: %d: maximum number of tiers. */
				__( 'Up to %d tiers are supported.', 'wpactpro-shipping-rate-builder' ),
				self::MAX_TIERS
			);
			$tiers = array_slice( $tiers, 0, self::MAX_TIERS );
		}
		$clean_tiers = array();
		foreach ( $tiers as $tier ) {
			$tier          = (array) $tier;
			$metric        = (string) ( $tier['metric'] ?? 'item_quantity' );
			$clean_tiers[] = array(
				'metric'   => in_array( $metric, self::TIER_METRICS, true ) ? $metric : 'item_quantity',
				'min'      => (float) ( $tier['min'] ?? 0 ),
				'max'      => ( ! isset( $tier['max'] ) || '' === $tier['max'] || null === $tier['max'] ) ? null : (float) $tier['max'],
				'amount'   => max( 0.0, (float) ( $tier['amount'] ?? 0 ) ),
				'per_unit' => ! empty( $tier['per_unit'] ),
			);
		}

		return array(
			'type'      => $type,
			'amount'    => $amount,
			'free_over' => $free_over,
			'tiers'     => $clean_tiers,
		);
	}
}
