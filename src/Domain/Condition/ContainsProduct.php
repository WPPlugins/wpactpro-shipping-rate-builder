<?php
namespace WPActpro\ShippingRules\Domain\Condition;

use WPActpro\ShippingRules\Contracts\ConditionType;
use WPActpro\ShippingRules\Domain\CartContext;
use WPActpro\ShippingRules\Domain\Operators;

final class ContainsProduct implements ConditionType {
	public function get_key(): string {
		return 'contains_product';
	}

	public function get_schema(): array {
		return array(
			'label'     => __( 'Cart contains product', 'wpactpro-shipping-rate-builder' ),
			'group'     => 'products',
			'operators' => Operators::SET,
			'value'     => array(
				'kind'     => 'product',
				'multiple' => true,
			),
		);
	}

	public function matches( CartContext $ctx, array $config ): bool {
		return Operators::set( $ctx->product_ids(), (string) ( $config['operator'] ?? '' ), array_map( 'intval', (array) ( $config['value'] ?? array() ) ) );
	}
}
