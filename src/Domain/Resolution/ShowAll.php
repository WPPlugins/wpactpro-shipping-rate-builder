<?php
namespace WPActpro\ShippingRules\Domain\Resolution;

use WPActpro\ShippingRules\Contracts\ResolutionMode;

/** Every matched rule adds its rate; the customer picks. Default (doc 10). */
final class ShowAll implements ResolutionMode {
	public function get_key(): string {
		return 'show_all';
	}

	public function get_label(): string {
		return __( 'Show all matching rates', 'wpactpro-shipping-rate-builder' );
	}

	public function get_description(): string {
		return __( 'Every rule that matches the cart offers its rate — the customer picks.', 'wpactpro-shipping-rate-builder' );
	}

	public function resolve( array $matched ): array {
		return $matched;
	}
}
