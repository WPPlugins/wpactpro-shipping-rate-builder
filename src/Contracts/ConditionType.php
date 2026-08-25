<?php
namespace WPActpro\ShippingRules\Contracts;

use WPActpro\ShippingRules\Domain\CartContext;

/**
 * Public contract (ADR-006): condition types — core and future add-on — implement
 * this. The schema drives the builder UI and REST validation (M2) so most
 * condition types never need custom UI code.
 */
interface ConditionType {
	public function get_key(): string;

	/** Field description consumed by the builder + REST meta endpoint. */
	public function get_schema(): array;

	public function matches( CartContext $ctx, array $config ): bool;
}
