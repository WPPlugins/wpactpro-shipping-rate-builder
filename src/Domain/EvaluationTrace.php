<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * Result of one engine run: matched rules with costs, the per-rule trace, and
 * the names of any cart items that blocked a dimensional condition from
 * running. The same trace powers the M2 simulator — the simulator IS the
 * engine (doc 05).
 */
final class EvaluationTrace {
	/** @var array<int, array{rule: Rule, cost: float}> */
	private array $matched;

	/** @var array<int, array> */
	private array $trace;

	/** @var string[] Names of cart items with no dimensions set. */
	private array $missing_dimensions;

	/** @var array<int, array{rule: Rule, cost: float}> */
	private array $surcharges;

	public function __construct( array $matched, array $trace, array $missing_dimensions = array(), array $surcharges = array() ) {
		$this->matched            = $matched;
		$this->trace              = $trace;
		$this->missing_dimensions = $missing_dimensions;
		$this->surcharges         = $surcharges;
	}

	/** @return array<int, array{rule: Rule, cost: float}> */
	public function matched(): array {
		return $this->matched;
	}

	/** @return array<int, array> */
	public function trace(): array {
		return $this->trace;
	}

	/**
	 * Names of cart items that blocked dimensional conditions from running —
	 * carried from CartContext::items_missing_dimensions() so the REST layer
	 * (and the Simulator, through it) can tell the merchant which product to
	 * fix, rather than a rule quietly never firing.
	 *
	 * @return string[]
	 */
	/**
	 * Costs that add to every surviving rate rather than offering one.
	 *
	 * Separate from matched() on purpose: resolution picks between *options*,
	 * and a surcharge is not an option. Summing it into the same list would
	 * turn "Standard 5, Express 15, handling 2" into a single 22 rate, which is
	 * what a naive sum-all-matching mode does and what this avoids.
	 *
	 * @since 1.8.0
	 *
	 * @return array<int, array{rule: Rule, cost: float}>
	 */
	public function surcharges(): array {
		return $this->surcharges;
	}

	public function missing_dimensions(): array {
		return $this->missing_dimensions;
	}
}
