<?php
namespace WPActpro\ShippingRules\Domain\Condition;

use WPActpro\ShippingRules\Contracts\ConditionType;
use WPActpro\ShippingRules\Domain\CartContext;
use WPActpro\ShippingRules\Domain\Operators;

final class ItemQuantity implements ConditionType {
	public function get_key(): string {
		return 'item_quantity';
	}

	public function get_schema(): array {
		return array(
			'label'     => __( 'Item quantity', 'wpactpro-shipping-rate-builder' ),
			'group'     => 'cart',
			'operators' => Operators::NUMERIC,
			'value'     => array( 'kind' => 'integer' ),
		);
	}

	public function matches( CartContext $ctx, array $config ): bool {
		return Operators::numeric( (float) $ctx->item_count(), (string) ( $config['operator'] ?? '' ), $config['value'] ?? null );
	}
}
