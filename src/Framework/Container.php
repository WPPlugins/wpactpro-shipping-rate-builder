<?php
namespace WPActpro\ShippingRules\Framework;

use InvalidArgumentException;

/**
 * Minimal lazy service container (PSR-11-style, no external dependency).
 */
final class Container {
	/** @var array<string, callable> */
	private array $definitions = array();

	/** @var array<string, mixed> */
	private array $resolved = array();

	public function set( string $id, callable $factory ): void {
		$this->definitions[ $id ] = $factory;
		unset( $this->resolved[ $id ] );
	}

	/** @return mixed */
	public function get( string $id ) {
		if ( array_key_exists( $id, $this->resolved ) ) {
			return $this->resolved[ $id ];
		}
		if ( ! isset( $this->definitions[ $id ] ) ) {
			throw new InvalidArgumentException( esc_html( "No definition for {$id}" ) );
		}
		$this->resolved[ $id ] = ( $this->definitions[ $id ] )( $this );
		return $this->resolved[ $id ];
	}

	public function has( string $id ): bool {
		return isset( $this->definitions[ $id ] );
	}
}
