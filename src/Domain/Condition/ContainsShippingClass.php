<?php
namespace WPActpro\ShippingRules\Domain\Condition;

use WPActpro\ShippingRules\Contracts\ConditionType;
use WPActpro\ShippingRules\Domain\CartContext;
use WPActpro\ShippingRules\Domain\Operators;

final class ContainsShippingClass implements ConditionType {
	public function get_key(): string {
		return 'contains_shipping_class';
	}

	public function get_schema(): array {
		return array(
			'label'     => __( 'Cart contains shipping class', 'wpactpro-shipping-rate-builder' ),
			'group'     => 'products',
			'operators' => Operators::SET,
			'value'     => array(
				'kind'     => 'shipping_class',
				'multiple' => true,
			),
		);
	}

	public function matches( CartContext $ctx, array $config ): bool {
		return Operators::set( $ctx->shipping_classes(), (string) ( $config['operator'] ?? '' ), array_map( 'strval', (array) ( $config['value'] ?? array() ) ) );
	}
}
