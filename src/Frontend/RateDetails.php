<?php
namespace WPActpro\ShippingRules\Frontend;

/**
 * Delivery time and description under a rate on the classic cart and checkout.
 *
 * The block checkout reads both from the rate itself (WooCommerce 9.2+ rate
 * fields, set in Integration\ShippingMethod): delivery time under every rate,
 * description under the selected one. The classic templates print neither, so
 * this does it the same way, on the classic-only woocommerce_after_shipping_rate
 * hook. Nothing is printed for the block checkout, which would otherwise show a
 * second copy.
 *
 * @since 1.11.0
 */
final class RateDetails {
	public function register(): void {
		add_action( 'woocommerce_after_shipping_rate', array( $this, 'render' ), 10, 2 );
	}

	/**
	 * @param mixed      $rate  The rate being listed; WC_Shipping_Rate in practice.
	 * @param int|string $index Package index.
	 */
	public function render( $rate, $index = 0 ): void {
		if ( ! $rate instanceof \WC_Shipping_Rate || 'wpactpro_sr' !== $rate->get_method_id() ) {
			return;
		}
		if ( ! method_exists( $rate, 'get_delivery_time' ) ) {
			return; // WooCommerce before 9.2 has no rate fields to read.
		}

		$delivery_time = (string) $rate->get_delivery_time();
		$description   = $this->is_selected( $rate, $index ) ? (string) $rate->get_description() : '';

		$lines = array_filter( array( $delivery_time, $description ), 'strlen' );
		if ( array() === $lines ) {
			return;
		}

		$html = array();
		foreach ( $lines as $line ) {
			$html[] = '<small>' . esc_html( $line ) . '</small>';
		}
		echo '<div class="wpactpro-sr-rate-details">' . implode( '<br>', $html ) . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- each line escaped above.
	}

	/**
	 * Whether the shopper has this rate chosen for the package. With no choice
	 * recorded yet, every rate counts as selected so the text is not hidden on
	 * a first render.
	 *
	 * @param \WC_Shipping_Rate $rate  Rate.
	 * @param int|string        $index Package index.
	 */
	private function is_selected( \WC_Shipping_Rate $rate, $index ): bool {
		$session = function_exists( 'WC' ) ? WC()->session : null;
		$chosen  = $session ? (array) $session->get( 'chosen_shipping_methods', array() ) : array();
		return ! isset( $chosen[ $index ] ) || $chosen[ $index ] === $rate->get_id();
	}
}
