<?php
namespace WPActpro\ShippingRules\Domain\Condition;

use WPActpro\ShippingRules\Contracts\ConditionType;
use WPActpro\ShippingRules\Domain\CartContext;
use WPActpro\ShippingRules\Domain\Operators;

final class CartSubtotal implements ConditionType {
	public function get_key(): string {
		return 'cart_subtotal';
	}

	public function get_schema(): array {
		return array(
			'label'     => __( 'Cart subtotal', 'wpactpro-shipping-rate-builder' ),
			'group'     => 'cart',
			'operators' => Operators::NUMERIC,
			'value'     => array( 'kind' => 'money' ),
		);
	}

	public function matches( CartContext $ctx, array $config ): bool {
		return Operators::numeric( $ctx->subtotal(), (string) ( $config['operator'] ?? '' ), $config['value'] ?? null );
	}
}
