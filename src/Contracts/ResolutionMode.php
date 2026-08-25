<?php
namespace WPActpro\ShippingRules\Contracts;

/**
 * Public contract (ADR-006): decides which matched rules become checkout rates.
 * Free core ships show_all and priority_only; further modes are add-on territory.
 */
interface ResolutionMode {
	public function get_key(): string;

	/** Human-readable name for the settings screen. */
	public function get_label(): string;

	/** One-sentence explanation shown under the label. */
	public function get_description(): string;

	/**
	 * @param array<int, array{rule: \WPActpro\ShippingRules\Domain\Rule, cost: float}> $matched Ordered by priority.
	 * @return array<int, array{rule: \WPActpro\ShippingRules\Domain\Rule, cost: float}>
	 */
	public function resolve( array $matched ): array;
}
