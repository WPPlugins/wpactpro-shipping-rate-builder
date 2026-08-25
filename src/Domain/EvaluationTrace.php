<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * Result of one engine run: matched rules with costs plus the per-rule trace.
 * The same trace powers the M2 simulator — the simulator IS the engine (doc 05).
 */
final class EvaluationTrace {
	/** @var array<int, array{rule: Rule, cost: float}> */
	private array $matched;

	/** @var array<int, array> */
	private array $trace;

	public function __construct( array $matched, array $trace ) {
		$this->matched = $matched;
		$this->trace   = $trace;
	}

	/** @return array<int, array{rule: Rule, cost: float}> */
	public function matched(): array {
		return $this->matched;
	}

	/** @return array<int, array> */
	public function trace(): array {
		return $this->trace;
	}
}
