<?php
namespace WPActpro\ShippingRules\Domain\Condition;

use WPActpro\ShippingRules\Contracts\ConditionType;
use WPActpro\ShippingRules\Domain\CartContext;

final class Registry {
	/** @var array<string, ConditionType> */
	private array $types = array();

	public function register( ConditionType $type ): void {
		$this->types[ $type->get_key() ] = $type;
	}

	public static function with_core_types(): self {
		$registry = new self();
		foreach ( array(
			new CartSubtotal(),
			new CartWeight(),
			new ItemQuantity(),
			new ContainsProduct(),
			new ContainsCategory(),
			new ContainsTag(),
			new ContainsShippingClass(),
		) as $type ) {
			$registry->register( $type );
		}
		return $registry;
	}

	public function matches( CartContext $ctx, array $config ): bool {
		$key = (string) ( $config['type'] ?? '' );
		if ( ! isset( $this->types[ $key ] ) ) {
			throw new UnknownConditionType( esc_html( "Unknown condition type: {$key}" ) );
		}
		return $this->types[ $key ]->matches( $ctx, $config );
	}

	/** @return array<string, array> key => schema, for the M2 builder/REST meta. */
	public function schemas(): array {
		$schemas = array();
		foreach ( $this->types as $key => $type ) {
			$schemas[ $key ] = $type->get_schema();
		}
		return $schemas;
	}
}
