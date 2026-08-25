<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * Immutable snapshot of one shipping package. Built once per calculation by
 * Integration\CartContextFactory — Domain code never touches WC()/WP directly.
 */
final class CartContext {
	private float $subtotal;
	private float $total_weight;
	private int $item_count;

	/** @var int[] */
	private array $product_ids;

	/** @var int[] */
	private array $category_ids;

	/** @var string[] */
	private array $shipping_classes;

	/** @var string[] */
	private array $customer_roles;

	private int $timestamp;

	/** @var string[] */
	private array $applied_coupons;

	public function __construct( float $subtotal, float $total_weight, int $item_count, array $product_ids, array $category_ids, array $shipping_classes, array $customer_roles = array(), ?int $timestamp = null, array $applied_coupons = array() ) {
		$this->subtotal         = $subtotal;
		$this->total_weight     = $total_weight;
		$this->item_count       = $item_count;
		$this->product_ids      = array_values( array_map( 'intval', $product_ids ) );
		$this->category_ids     = array_values( array_map( 'intval', $category_ids ) );
		$this->shipping_classes = array_values( array_map( 'strval', $shipping_classes ) );
		$this->customer_roles   = array_values( array_map( 'strval', $customer_roles ) );
		$this->timestamp        = $timestamp ?? time();
		$this->applied_coupons  = array_values( array_map( 'strval', $applied_coupons ) );
	}

	public function subtotal(): float {
		return $this->subtotal;
	}

	public function total_weight(): float {
		return $this->total_weight;
	}

	public function item_count(): int {
		return $this->item_count;
	}

	/** @return int[] */
	public function product_ids(): array {
		return $this->product_ids;
	}

	/** @return int[] */
	public function category_ids(): array {
		return $this->category_ids;
	}

	/** @return string[] */
	public function shipping_classes(): array {
		return $this->shipping_classes;
	}

	/** @return string[] */
	public function customer_roles(): array {
		return $this->customer_roles;
	}

	/**
	 * True UTC epoch (seconds since 1970-01-01 00:00:00 UTC) — the same value
	 * PHP's `time()` returns, NOT site-local time. Reading it with `gmdate()`
	 * or `new DateTime( '@' . $ts )` gives UTC, not the merchant's timezone.
	 * Callers that need the site's local time (e.g. a "between 09:00 and
	 * 17:00" or day-of-week condition) must localize at read time via
	 * `wp_date()`, e.g. `wp_date( 'G', $ctx->timestamp() )` for the local
	 * hour, `wp_date( 'N', $ctx->timestamp() )` for the local ISO
	 * day-of-week — WordPress's own recommended, timezone-safe pattern.
	 */
	public function timestamp(): int {
		return $this->timestamp;
	}

	/** @return string[] */
	public function applied_coupons(): array {
		return $this->applied_coupons;
	}
}
