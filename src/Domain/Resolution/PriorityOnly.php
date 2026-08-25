<?php
namespace WPActpro\ShippingRules\Domain\Resolution;

use WPActpro\ShippingRules\Contracts\ResolutionMode;

/** Only the top rule in the dashboard order applies. */
final class PriorityOnly implements ResolutionMode {
	public function get_key(): string {
		return 'priority_only';
	}

	public function get_label(): string {
		return __( 'Only the highest rule applies', 'wpactpro-shipping-rate-builder' );
	}

	public function get_description(): string {
		return __( 'Rules are checked top to bottom; the first match sets the rate.', 'wpactpro-shipping-rate-builder' );
	}

	public function resolve( array $matched ): array {
		return array() === $matched ? array() : array( $matched[0] );
	}
}
