<?php
namespace WPActpro\ShippingRules\Domain\Cost;

/**
 * A cost that cannot be priced honestly for this cart.
 *
 * Thrown rather than returning a guess, so the rule is skipped with a reason
 * the Simulator and decisions log can explain, instead of under-charging.
 *
 * @since 1.11.0
 */
final class UnpricedCost extends \RuntimeException {
	/** An item in the cart has no dimensions set. */
	public const MISSING_DIMENSIONS = 'missing_dimensions';

	/** No dimensional weight divisor is set. */
	public const NO_DIVISOR = 'no_divisor';

	private string $reason;

	public function __construct( string $reason ) {
		parent::__construct( esc_html( "Cost cannot be priced: {$reason}" ) );
		$this->reason = $reason;
	}

	public function reason(): string {
		return $this->reason;
	}
}
