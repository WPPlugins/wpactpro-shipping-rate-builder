<?php
namespace WPActpro\ShippingRules\Domain;

use Throwable;
use WPActpro\ShippingRules\Domain\Condition\Registry;
use WPActpro\ShippingRules\Domain\Cost\Calculator;
use WPActpro\ShippingRules\Domain\Cost\UnpricedCost;

/**
 * Pure evaluation over a CartContext — no I/O inside (doc 05). A rule that
 * errors is skipped and recorded in the trace, never fatal (doc 18).
 */
final class RuleEngine {
	private Registry $conditions;
	private Calculator $calculator;

	public function __construct( Registry $conditions, Calculator $calculator ) {
		$this->conditions = $conditions;
		$this->calculator = $calculator;
	}

	/**
	 * @param Rule[] $rules Ordered by priority ASC.
	 */
	public function evaluate( array $rules, CartContext $ctx ): EvaluationTrace {
		$matched    = array();
		$surcharges = array();
		$trace      = array();

		foreach ( $rules as $rule ) {
			$row = array(
				'rule_id' => $rule->id(),
				'title'   => $rule->title(),
				'matched' => false,
			);

			if ( ! $rule->is_evaluated() ) {
				$row['skip_reason'] = 'inactive';
				$trace[]            = $row;
				continue;
			}

			try {
				$groups        = $rule->condition_groups();
				$group_results = array();
				$any_matched   = false;

				foreach ( $groups as $group ) {
					$failed = null;

					foreach ( (array) ( $group['conditions'] ?? array() ) as $condition ) {
						if ( ! $this->conditions->matches( $ctx, (array) $condition ) ) {
							$failed = $condition;
							break;
						}
					}

					$group_results[] = array(
						'matched'          => null === $failed,
						'failed_condition' => $failed,
					);

					if ( null === $failed ) {
						$any_matched = true;
						// No break: nothing consumes every group's outcome
						// today (the Simulator reads only skip_reason and
						// failed_condition), but $row['groups'] is already the
						// right shape if that changes, and groups are few
						// enough that evaluating them all costs nothing
						// measurable on the checkout path.
					}
				}

				$row['groups'] = $group_results;

				if ( ! $any_matched ) {
					$row['skip_reason'] = 'condition_failed';
					// The first group's failure is the most useful single
					// explanation; the full picture is in $row['groups'].
					$row['failed_condition'] = $group_results[0]['failed_condition'] ?? null;
					$trace[]                 = $row;
					continue;
				}
				$cost           = $this->calculator->calculate( $rule->cost(), $ctx );
				$row['matched'] = true;
				$row['cost']    = $cost;

				if ( $rule->is_surcharge() ) {
					$row['surcharge'] = true;
				}

				/*
				 * A shadow rule stops here. It matched, and the trace says so
				 * along with what it would have charged — but it never reaches
				 * $matched, so no rate is offered and no customer is affected.
				 * "Recorded" and "charged" are the same thing everywhere else in
				 * this method; this is the one place they come apart.
				 *
				 * Checked before the surcharge branch so the two flags stay
				 * independent: a shadow surcharge is a rehearsal of a component,
				 * recorded and never added.
				 */
				if ( $rule->is_shadow() ) {
					$row['shadow'] = true;
					$trace[]       = $row;
					continue;
				}

				/*
				 * A surcharge is a component of a price, not a price. Keeping it
				 * out of $matched keeps it out of resolution, which chooses
				 * between options — and a handling fee is not an option.
				 */
				if ( $rule->is_surcharge() ) {
					$surcharges[] = array(
						'rule' => $rule,
						'cost' => $cost,
					);
					$trace[]      = $row;
					continue;
				}

				$matched[] = array(
					'rule' => $rule,
					'cost' => $cost,
				);
			} catch ( UnpricedCost $e ) {
				// Not a fault: the cart cannot be measured, and the reason says
				// what the merchant has to fix (an item's dimensions, the divisor).
				$row['skip_reason']     = 'unpriced';
				$row['unpriced_reason'] = $e->reason();
			} catch ( Throwable $e ) {
				$row['skip_reason'] = 'error';
				$row['error']       = $e->getMessage();
			}
			$trace[] = $row;
		}

		return new EvaluationTrace( $matched, $trace, $ctx->items_missing_dimensions(), $surcharges );
	}
}
