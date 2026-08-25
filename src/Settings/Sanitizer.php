<?php
namespace WPActpro\ShippingRules\Settings;

/**
 * Settings document sanitizer — whitelist keys, coerce, default (doc 10).
 * Allowed resolution modes are injected so add-on modes validate without this
 * class knowing they exist.
 */
final class Sanitizer {
	private const DEFAULT_MODES = array( 'show_all', 'priority_only' );

	/** @var string[] */
	private array $modes;

	/** @param string[] $modes */
	public function __construct( array $modes = self::DEFAULT_MODES ) {
		$this->modes = array() === $modes ? self::DEFAULT_MODES : array_values( $modes );
	}

	public function sanitize( array $input ): array {
		$mode = (string) ( $input['resolution_mode'] ?? 'show_all' );
		return array(
			'resolution_mode' => in_array( $mode, $this->modes, true ) ? $mode : 'show_all',
			'delete_data'     => ! empty( $input['delete_data'] ),
			'progress_bar'    => ! isset( $input['progress_bar'] ) || ! empty( $input['progress_bar'] ),
		);
	}
}
