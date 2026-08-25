<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * Normalises a rule document's conditions into groups.
 *
 * A rule matches when ANY group matches; a group matches when ALL of its
 * conditions match. v1 documents store a flat `conditions` list; v2 stores
 * `condition_groups`. Both shapes arrive here and leave as groups, so the
 * duality lives in exactly one place on the PHP side.
 */
final class ConditionGroups {
	/**
	 * @param array $doc A rule document, v1 or v2.
	 * @return array<int, array{conditions: array}> Always at least one group.
	 */
	public static function from_document( array $doc ): array {
		$groups = array();

		if ( isset( $doc['condition_groups'] ) && is_array( $doc['condition_groups'] ) ) {
			// v2 wins outright when both keys are present: a document that
			// carries groups was written by a version that understood them.
			foreach ( $doc['condition_groups'] as $group ) {
				$conditions = is_array( $group ) ? ( $group['conditions'] ?? array() ) : array();
				$groups[]   = array( 'conditions' => array_values( (array) $conditions ) );
			}
		} elseif ( isset( $doc['conditions'] ) ) {
			// Cast rather than type-check: v1 did, and a malformed payload must
			// still reach sanitize_condition() to be reported as an invalid
			// condition. Ignoring the key instead yields zero groups, and the
			// zero-groups guard below would turn a rejected document into a
			// rule that matches every cart.
			$groups[] = array( 'conditions' => array_values( (array) $doc['conditions'] ) );
		}

		// A rule with no conditions matches every cart. With zero groups,
		// "true if any group is true" would make it match nothing instead —
		// silently inverting every condition-less rule. One empty group
		// matches vacuously, which is the v1 result.
		if ( array() === $groups ) {
			$groups[] = array( 'conditions' => array() );
		}

		return $groups;
	}

	/**
	 * Every condition across every group, in order.
	 *
	 * @param array<int, array{conditions: array}> $groups The groups to flatten.
	 * @return array[]
	 */
	public static function flatten( array $groups ): array {
		$out = array();

		foreach ( $groups as $group ) {
			foreach ( (array) ( $group['conditions'] ?? array() ) as $condition ) {
				$out[] = $condition;
			}
		}

		return $out;
	}
}
