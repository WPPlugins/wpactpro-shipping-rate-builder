<?php
namespace WPActpro\ShippingRules\Domain\Condition;

use WPActpro\ShippingRules\Contracts\ConditionType;
use WPActpro\ShippingRules\Domain\CartContext;
use WPActpro\ShippingRules\Domain\Operators;

final class ContainsCategory implements ConditionType {
	public function get_key(): string {
		return 'contains_category';
	}

	public function get_schema(): array {
		return array(
			'label'     => __( 'Cart contains category', 'wpactpro-shipping-rate-builder' ),
			'group'     => 'products',
			'operators' => Operators::SET,
			'value'     => array(
				'kind'     => 'category',
				'multiple' => true,
			),
		);
	}

	public function matches( CartContext $ctx, array $config ): bool {
		return Operators::set( $ctx->category_ids(), (string) ( $config['operator'] ?? '' ), array_map( 'intval', (array) ( $config['value'] ?? array() ) ) );
	}
}
