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

		/*
		 * The dimensional weight divisor, from the merchant's courier contract
		 * — 5000 for cm/kg, 139 for in/lb. Zero means unset, which makes the
		 * dimensional weight condition unavailable rather than making it
		 * evaluate to zero: a merchant who has not told us how their courier
		 * prices has not agreed to any particular answer.
		 */
		$raw_divisor = $input['dim_divisor'] ?? 0;
		$divisor     = is_numeric( $raw_divisor ) ? (float) $raw_divisor : 0.0;

		return array(
			'resolution_mode' => in_array( $mode, $this->modes, true ) ? $mode : 'show_all',
			'delete_data'     => ! empty( $input['delete_data'] ),
			'progress_bar'    => ! isset( $input['progress_bar'] ) || ! empty( $input['progress_bar'] ),
			'dim_divisor'     => $divisor > 0 && is_finite( $divisor ) ? $divisor : 0.0,
		);
	}
}
