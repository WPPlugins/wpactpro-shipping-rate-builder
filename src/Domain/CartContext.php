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

	/**
	 * Product tag ids in the cart; a variation carries its parent's.
	 *
	 * @var int[]
	 */
	private array $tag_ids = array();

	/**
	 * Global attribute value (pa_* term) ids in the cart.
	 *
	 * @var int[]
	 */
	private array $attribute_term_ids = array();

	/** @var string[] */
	private array $shipping_classes;

	/** @var string[] */
	private array $customer_roles;

	private int $timestamp;

	/** @var string[] */
	private array $applied_coupons;

	private float $total_volume = 0.0;

	private float $max_dimension = 0.0;

	/** @var string[] Names of cart items with no dimensions set. */
	private array $items_missing_dimensions = array();

	private string $destination_postcode = '';

	private string $destination_city = '';

	private string $destination_country = '';

	/**
	 * WordPress user id of the shopper, or 0 for a guest.
	 *
	 * @var int
	 */
	private int $customer_id = 0;

	/**
	 * One entry per cart line: its categories and its subtotal.
	 *
	 * @var array<int, array{categories: int[], subtotal: float}>
	 */
	private array $lines = array();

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

	/**
	 * A copy carrying the cart's product tags.
	 *
	 * A wither, like the others, so existing callers of the constructor need no
	 * change.
	 *
	 * @since 1.11.0
	 *
	 * @param array $tag_ids Product tag term ids.
	 */
	public function with_tags( array $tag_ids ): self {
		$clone          = clone $this;
		$clone->tag_ids = array_values( array_unique( array_map( 'intval', $tag_ids ) ) );

		return $clone;
	}

	/**
	 * @since 1.11.0
	 * @return int[]
	 */
	public function tag_ids(): array {
		return $this->tag_ids;
	}

	/**
	 * A copy carrying the cart's global attribute values.
	 *
	 * @since 1.11.0
	 *
	 * @param array $term_ids Attribute (pa_*) term ids.
	 */
	public function with_attribute_terms( array $term_ids ): self {
		$clone                     = clone $this;
		$clone->attribute_term_ids = array_values( array_unique( array_map( 'intval', $term_ids ) ) );

		return $clone;
	}

	/**
	 * @since 1.11.0
	 * @return int[]
	 */
	public function attribute_term_ids(): array {
		return $this->attribute_term_ids;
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

	/**
	 * A copy carrying the cart's measurements.
	 *
	 * A wither rather than a setter: this object is handed to every condition
	 * in turn, so a mutating call would let one condition change what the next
	 * one sees. A wither rather than constructor arguments because the
	 * constructor already takes nine, PHP 7.4 has no named arguments, and the
	 * destination branch adds three more.
	 *
	 * @param float    $total_volume    Sum of l×w×h across the cart, in the store's dimension unit cubed.
	 * @param float    $max_dimension   Longest single side of any item in the cart.
	 * @param string[] $missing         Names of items with no dimensions set.
	 */
	public function with_dimensions( float $total_volume, float $max_dimension, array $missing ): self {
		$clone                           = clone $this;
		$clone->total_volume             = $total_volume;
		$clone->max_dimension            = $max_dimension;
		$clone->items_missing_dimensions = array_values( array_map( 'strval', $missing ) );

		return $clone;
	}

	public function total_volume(): float {
		return $this->total_volume;
	}

	public function max_dimension(): float {
		return $this->max_dimension;
	}

	/**
	 * Names of cart items with no dimensions set.
	 *
	 * Names, not a count: the Simulator has to tell the merchant WHICH product
	 * to fix, and a count sends them hunting through the catalogue.
	 *
	 * @return string[]
	 */
	public function items_missing_dimensions(): array {
		return $this->items_missing_dimensions;
	}

	/**
	 * A copy carrying the shipping destination.
	 *
	 * A second wither rather than more parameters on the first: dimensions come
	 * from the cart's products and the destination from the package's address,
	 * so a combined wither would force every caller to supply both or pass
	 * placeholders for the half it does not have.
	 *
	 * @param string $postcode Raw destination postcode; normalised at match time, not here.
	 * @param string $city     Raw destination city.
	 * @param string $country  ISO country code, used to normalise the postcode correctly.
	 */
	public function with_destination( string $postcode, string $city, string $country ): self {
		$clone                       = clone $this;
		$clone->destination_postcode = $postcode;
		$clone->destination_city     = $city;
		$clone->destination_country  = $country;

		return $clone;
	}

	/**
	 * A copy identifying the shopper.
	 *
	 * A third wither for the same reason as the second: the customer comes from
	 * the session, not from the cart's contents or its address, and a combined
	 * wither would force callers to supply what they do not have.
	 *
	 * @since 1.7.0
	 *
	 * @param int $customer_id WordPress user id, or 0 for a guest.
	 */
	public function with_customer( int $customer_id ): self {
		$clone              = clone $this;
		$clone->customer_id = max( 0, $customer_id );

		return $clone;
	}

	/**
	 * The shopper's WordPress user id, or 0 when nobody is logged in.
	 *
	 * @since 1.7.0
	 */
	public function customer_id(): int {
		return $this->customer_id;
	}

	/**
	 * A copy carrying each cart line's categories and subtotal.
	 *
	 * Per line, not a category => subtotal map: a product can sit in two of the
	 * categories a rule names, and only the lines can tell the engine to count
	 * it once. A fourth wither for the same reason as the others — this comes
	 * from the cart's contents and is not needed by most callers.
	 *
	 * @since 1.9.2
	 *
	 * @param array<int, array{categories?: int[], subtotal?: float}> $lines Cart lines.
	 */
	public function with_lines( array $lines ): self {
		$clone        = clone $this;
		$clone->lines = array();

		foreach ( $lines as $line ) {
			$clone->lines[] = array(
				'categories' => array_values( array_map( 'intval', (array) ( $line['categories'] ?? array() ) ) ),
				'subtotal'   => (float) ( $line['subtotal'] ?? 0 ),
			);
		}

		return $clone;
	}

	/**
	 * @since 1.9.2
	 *
	 * @return array<int, array{categories: int[], subtotal: float}>
	 */
	public function lines(): array {
		return $this->lines;
	}

	/**
	 * Combined subtotal of the lines in any of the given categories.
	 *
	 * Each line counts once, however many of the categories it belongs to, and
	 * on the same basis as subtotal(): before tax and coupons.
	 *
	 * @since 1.9.2
	 *
	 * @param int[] $category_ids Categories to total.
	 */
	public function subtotal_in_categories( array $category_ids ): float {
		$wanted = array_map( 'intval', $category_ids );
		$total  = 0.0;

		foreach ( $this->lines as $line ) {
			if ( array() !== array_intersect( $line['categories'], $wanted ) ) {
				$total += $line['subtotal'];
			}
		}

		return $total;
	}

	public function destination_postcode(): string {
		return $this->destination_postcode;
	}

	public function destination_city(): string {
		return $this->destination_city;
	}

	/** ISO country code. Carried because postcode normalisation is country-specific. */
	public function destination_country(): string {
		return $this->destination_country;
	}
}
