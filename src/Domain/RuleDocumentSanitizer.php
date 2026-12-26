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
	private const COST_TYPES   = array( 'flat', 'per_item', 'per_weight', 'per_billable_weight', 'percentage' );
	private const TIER_METRICS = array( 'item_quantity', 'cart_weight', 'cart_subtotal' );
	private const MAX_TIERS    = 5;

	/** Value kinds that hold a measurement or an amount: never negative. */
	private const NUMERIC_KINDS = array( 'money', 'weight', 'volume', 'dimension', 'integer', 'number' );

	/** Value kinds that hold a list the merchant picks from: never empty. */
	private const LIST_KINDS = array( 'product', 'category', 'tag', 'shipping_class', 'multiselect', 'lookup' );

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
				'label'         => sanitize_text_field( (string) ( ( $input['display'] ?? array() )['label'] ?? '' ) ),
				'description'   => sanitize_text_field( (string) ( ( $input['display'] ?? array() )['description'] ?? '' ) ),
				'delivery_time' => sanitize_text_field( (string) ( ( $input['display'] ?? array() )['delivery_time'] ?? '' ) ),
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
		if ( in_array( $kind, array( 'product', 'category', 'tag' ), true ) ) {
			$value = array_values( array_filter( array_map( 'intval', (array) $value ) ) );
		} elseif ( in_array( $kind, array( 'shipping_class', 'multiselect', 'lookup' ), true ) ) {
			$value = array_values( array_filter( array_map( 'sanitize_text_field', array_map( 'strval', (array) $value ) ), 'strlen' ) );
		} elseif ( in_array( $kind, array( 'select', 'text' ), true ) ) {
			$value = sanitize_text_field( (string) ( is_array( $value ) ? '' : $value ) );
			if ( '' === $value ) {
				$errors[ "{$path}.value" ] = __( 'Enter a value.', 'wpactpro-shipping-rate-builder' );
			}
		} elseif ( 'category_money' === $kind ) {
			// { categories: int[], amount: float|[float, float] } — a set and
			// a number in one condition, so neither generic branch fits.
			$raw        = is_array( $value ) ? $value : array();
			$categories = array_values( array_unique( array_filter( array_map( 'intval', (array) ( $raw['categories'] ?? array() ) ) ) ) );
			if ( array() === $categories ) {
				$errors[ "{$path}.value" ] = __( 'Choose at least one category.', 'wpactpro-shipping-rate-builder' );
			}
			$amount = $this->sanitize_number( $raw['amount'] ?? null, $operator, 'money', $path, $errors );
			$value  = array(
				'categories' => $categories,
				'amount'     => $amount,
			);
		} elseif ( in_array( $kind, array( 'date', 'time' ), true ) && 'between' === $operator ) {
			$pair = array_values( (array) $value );
			if ( count( $pair ) < 2 ) {
				$errors[ "{$path}.value" ] = __( 'Enter both a minimum and a maximum.', 'wpactpro-shipping-rate-builder' );
			}
			$value = array(
				sanitize_text_field( (string) ( $pair[0] ?? '' ) ),
				sanitize_text_field( (string) ( $pair[1] ?? '' ) ),
			);
			if ( ! isset( $errors[ "{$path}.value" ] ) ) {
				$this->check_moment( $value[0], $kind, $path, $errors );
				$this->check_moment( $value[1], $kind, $path, $errors );
			}
			// A time window may cross midnight (22:00–06:00); a date range may not.
			if ( ! isset( $errors[ "{$path}.value" ] ) && 'date' === $kind && $value[0] > $value[1] ) {
				$errors[ "{$path}.value" ] = __( 'The start date must be on or before the end date.', 'wpactpro-shipping-rate-builder' );
			}
		} elseif ( in_array( $kind, array( 'date', 'time' ), true ) ) {
			$value = sanitize_text_field( (string) ( is_array( $value ) ? '' : $value ) );
			$this->check_moment( $value, $kind, $path, $errors );
		} else {
			$value = $this->sanitize_number( $value, $operator, $kind, $path, $errors );
		}

		if ( in_array( $kind, self::LIST_KINDS, true ) && array() === $value ) {
			$errors[ "{$path}.value" ] = __( 'Choose at least one option.', 'wpactpro-shipping-rate-builder' );
		}

		return array(
			'type'     => $type,
			'operator' => $operator,
			'value'    => $value,
		);
	}

	/**
	 * A measurement or an amount, or a [min, max] pair of them for `between`.
	 *
	 * Rejects what no cart can have: a blank, a negative number, a fraction of
	 * an item, or a range whose minimum is above its maximum. The coerced value
	 * is still returned so the builder can show the merchant what they typed.
	 *
	 * @param mixed $value The submitted value.
	 * @return float|float[]
	 */
	private function sanitize_number( $value, string $operator, string $kind, string $path, array &$errors ) {
		$key = "{$path}.value";

		if ( 'between' === $operator ) {
			$pair = array_values( (array) $value );
			if ( count( $pair ) < 2 || ! $this->is_number( $pair[0] ) || ! $this->is_number( $pair[1] ) ) {
				$errors[ $key ] = __( 'Enter both a minimum and a maximum.', 'wpactpro-shipping-rate-builder' );
				return array( (float) ( $pair[0] ?? 0 ), (float) ( $pair[1] ?? 0 ) );
			}
			$pair = array( (float) $pair[0], (float) $pair[1] );
			$this->check_amount( $pair[0], $kind, $key, $errors );
			$this->check_amount( $pair[1], $kind, $key, $errors );
			if ( ! isset( $errors[ $key ] ) && $pair[0] > $pair[1] ) {
				$errors[ $key ] = __( 'The minimum must not be more than the maximum.', 'wpactpro-shipping-rate-builder' );
			}
			return $pair;
		}

		if ( is_array( $value ) || ! $this->is_number( $value ) ) {
			$errors[ $key ] = __( 'Enter a number.', 'wpactpro-shipping-rate-builder' );
			return 0.0;
		}

		$number = (float) $value;
		$this->check_amount( $number, $kind, $key, $errors );
		return $number;
	}

	/** @param mixed $value */
	private function is_number( $value ): bool {
		return is_numeric( $value ) && is_finite( (float) $value );
	}

	private function check_amount( float $number, string $kind, string $key, array &$errors ): void {
		if ( isset( $errors[ $key ] ) || ! in_array( $kind, self::NUMERIC_KINDS, true ) ) {
			return;
		}
		if ( $number < 0 ) {
			$errors[ $key ] = __( 'Enter a number of 0 or more.', 'wpactpro-shipping-rate-builder' );
		} elseif ( 'integer' === $kind && floor( $number ) !== $number ) {
			$errors[ $key ] = __( 'Enter a whole number.', 'wpactpro-shipping-rate-builder' );
		}
	}

	/** A date as YYYY-MM-DD or a time as HH:MM, the formats the browser's pickers send. */
	private function check_moment( string $value, string $kind, string $path, array &$errors ): void {
		$key = "{$path}.value";
		if ( isset( $errors[ $key ] ) ) {
			return;
		}
		if ( 'date' === $kind ) {
			$parsed = \DateTime::createFromFormat( '!Y-m-d', $value );
			if ( ! $parsed || $parsed->format( 'Y-m-d' ) !== $value ) {
				$errors[ $key ] = __( 'Enter a date.', 'wpactpro-shipping-rate-builder' );
			}
		} elseif ( ! preg_match( '/^([01]?\d|2[0-3]):[0-5]\d$/', trim( $value ) ) ) {
			$errors[ $key ] = __( 'Enter a time.', 'wpactpro-shipping-rate-builder' );
		}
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
		if ( null !== $free_over && $free_over < 0 ) {
			$errors['cost.free_over'] = __( 'The free shipping amount can’t be negative.', 'wpactpro-shipping-rate-builder' );
			$free_over                = 0.0;
		}

		/*
		 * An amount per item on top of the base cost. Meaningless on a per-item
		 * cost, which already charges per item, so it is dropped there rather
		 * than silently doubling the charge.
		 */
		$raw_extra      = $cost['per_item_extra'] ?? 0;
		$per_item_extra = ( null === $raw_extra || '' === $raw_extra ) ? 0.0 : (float) $raw_extra;
		if ( $per_item_extra < 0 ) {
			$errors['cost.per_item_extra'] = __( 'The per-item amount can’t be negative.', 'wpactpro-shipping-rate-builder' );
			$per_item_extra                = 0.0;
		}
		if ( 'per_item' === $type ) {
			$per_item_extra = 0.0;
		}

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
		foreach ( $tiers as $i => $tier ) {
			$tier   = (array) $tier;
			$metric = (string) ( $tier['metric'] ?? 'item_quantity' );
			$clean  = array(
				'metric'   => in_array( $metric, self::TIER_METRICS, true ) ? $metric : 'item_quantity',
				'min'      => (float) ( $tier['min'] ?? 0 ),
				'max'      => ( ! isset( $tier['max'] ) || '' === $tier['max'] || null === $tier['max'] ) ? null : (float) $tier['max'],
				'amount'   => (float) ( $tier['amount'] ?? 0 ),
				'per_unit' => ! empty( $tier['per_unit'] ),
			);
			if ( $clean['min'] < 0 || ( null !== $clean['max'] && $clean['max'] < 0 ) || $clean['amount'] < 0 ) {
				$errors[ "cost.tiers.{$i}" ] = __( 'Tier values can’t be negative.', 'wpactpro-shipping-rate-builder' );
				$clean['amount']             = max( 0.0, $clean['amount'] );
			} elseif ( null !== $clean['max'] && $clean['max'] < $clean['min'] ) {
				$errors[ "cost.tiers.{$i}" ] = __( 'A tier’s “to” value must not be less than its “from” value.', 'wpactpro-shipping-rate-builder' );
			}
			$clean_tiers[] = $clean;
		}

		return array(
			'type'           => $type,
			'amount'         => $amount,
			'per_item_extra' => $per_item_extra,
			'free_over'      => $free_over,
			'tiers'          => $clean_tiers,
		);
	}
}
