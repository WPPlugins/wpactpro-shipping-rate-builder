<?php
namespace WPActpro\ShippingRules\Domain\Condition;

use WPActpro\ShippingRules\Contracts\ConditionType;
use WPActpro\ShippingRules\Domain\CartContext;
use WPActpro\ShippingRules\Domain\Operators;

/**
 * Whether the cart holds a product with any of the chosen product tags.
 *
 * @since 1.11.0
 */
final class ContainsTag implements ConditionType {
	public function get_key(): string {
		return 'contains_tag';
	}

	public function get_schema(): array {
		return array(
			'label'     => __( 'Cart contains tag', 'wpactpro-shipping-rate-builder' ),
			'group'     => 'products',
			'operators' => Operators::SET,
			'value'     => array(
				'kind'     => 'tag',
				'multiple' => true,
			),
		);
	}

	public function matches( CartContext $ctx, array $config ): bool {
		return Operators::set( $ctx->tag_ids(), (string) ( $config['operator'] ?? '' ), array_map( 'intval', (array) ( $config['value'] ?? array() ) ) );
	}
}
