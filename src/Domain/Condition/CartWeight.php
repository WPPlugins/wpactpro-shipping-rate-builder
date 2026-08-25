<?php
namespace WPActpro\ShippingRules\Domain\Condition;

use WPActpro\ShippingRules\Contracts\ConditionType;
use WPActpro\ShippingRules\Domain\CartContext;
use WPActpro\ShippingRules\Domain\Operators;

final class CartWeight implements ConditionType {
	public function get_key(): string {
		return 'cart_weight';
	}

	public function get_schema(): array {
		return array(
			'label'     => __( 'Cart weight', 'wpactpro-shipping-rate-builder' ),
			'group'     => 'cart',
			'operators' => Operators::NUMERIC,
			'value'     => array( 'kind' => 'weight' ),
		);
	}

	public function matches( CartContext $ctx, array $config ): bool {
		return Operators::numeric( $ctx->total_weight(), (string) ( $config['operator'] ?? '' ), $config['value'] ?? null );
	}
}
