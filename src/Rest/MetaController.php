<?php
namespace WPActpro\ShippingRules\Rest;

use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;
use WPActpro\ShippingRules\Admin\ProFeatures;
use WPActpro\ShippingRules\Domain\Condition\Registry;
use WPActpro\ShippingRules\Settings\Sanitizer;

/**
 * /meta — everything the admin app needs for first paint: condition schemas,
 * zones, currency/units, settings. Also /lookup for async value pickers.
 */
final class MetaController {
	private Registry $conditions;

	private Sanitizer $sanitizer;

	/** @var array<string, \WPActpro\ShippingRules\Contracts\ResolutionMode> */
	private array $resolution_modes;

	public function __construct( Registry $conditions, Sanitizer $sanitizer, array $resolution_modes ) {
		$this->conditions       = $conditions;
		$this->sanitizer        = $sanitizer;
		$this->resolution_modes = $resolution_modes;
	}

	public function permission(): bool {
		return current_user_can( 'manage_woocommerce' );
	}

	public function register_routes(): void {
		register_rest_route(
			RulesController::NS,
			'/meta',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'meta' ),
				'permission_callback' => array( $this, 'permission' ),
			)
		);
		register_rest_route(
			RulesController::NS,
			'/lookup',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'lookup' ),
				'permission_callback' => array( $this, 'permission' ),
			)
		);
	}

	public function meta(): WP_REST_Response {
		return new WP_REST_Response( self::payload( $this->conditions, $this->sanitizer, $this->resolution_modes ), 200 );
	}

	/** Shared with Admin\Menu's boot payload — one source (doc 11 data-complete first paint). */
	public static function payload( Registry $conditions, Sanitizer $sanitizer, array $resolution_modes ): array {
		$zones = array(
			array(
				'id'   => 0,
				'name' => __( 'Rest of the world', 'wpactpro-shipping-rate-builder' ),
			),
		);
		foreach ( \WC_Shipping_Zones::get_zones() as $zone ) {
			$zones[] = array(
				'id'   => (int) $zone['id'],
				'name' => (string) $zone['zone_name'],
			);
		}

		// Keyed by the registry key (the canonical identifier used everywhere
		// else — settings_sanitizer's allowed values, the 'resolution' factory's
		// lookup), not $mode->get_key(): an add-on's registry key is what the
		// rest of the system treats as the mode's identity.
		$modes = array();
		foreach ( $resolution_modes as $key => $mode ) {
			$modes[] = array(
				'value' => (string) $key,
				'label' => $mode->get_label(),
				'desc'  => $mode->get_description(),
			);
		}

		return array(
			'schemas'          => $conditions->schemas(),
			'pro_features'     => ProFeatures::visible( $conditions->schemas(), self::capabilities() ),
			'zones'            => $zones,
			'currency'         => array(
				'code'   => get_woocommerce_currency(),
				// Explicit flags — see the note in Frontend\ProgressBar: the
				// PHP 8.1 default change makes an implicit call host-dependent.
				'symbol' => html_entity_decode( get_woocommerce_currency_symbol(), ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8' ),
			),

			/*
			 * The Simulator needs a country because postcode matching is
			 * country-specific: wc_get_wildcard_postcodes() formats the
			 * postcode per country before building the wildcard list, so
			 * "CB23 6DH" produces "CB23 6*" under GB and nothing spaced under
			 * "". Without a country the Simulator would disagree with live
			 * checkout, which always has one from the package's destination.
			 */
			'countries'        => self::countries(),
			'base_country'     => self::base_country(),
			'weight_unit'      => get_option( 'woocommerce_weight_unit', 'kg' ),
			'dimension_unit'   => get_option( 'woocommerce_dimension_unit', 'cm' ),
			'settings'         => $sanitizer->sanitize( (array) get_option( 'wpactpro_sr_settings', array() ) ),
			'resolution_modes' => $modes,
			'capabilities'     => self::capabilities(),
		);
	}

	/**
	 * Countries the store actually sells to, for the Simulator's destination.
	 *
	 * Scoped to the store's selling locations rather than every country on
	 * earth: it keeps the boot payload small and the dropdown usable, and a
	 * merchant cannot receive an order from a country they refuse to sell to.
	 *
	 * @return array<int, array<string, string>>
	 */
	private static function countries(): array {
		$countries = array();
		foreach ( WC()->countries->get_allowed_countries() as $code => $name ) {
			$countries[] = array(
				'code' => (string) $code,
				'name' => html_entity_decode( (string) $name, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8' ),
			);
		}

		return $countries;
	}

	/** The store's own country — the Simulator's default destination. */
	private static function base_country(): string {
		$base = wc_get_base_location();

		return (string) ( $base['country'] ?? '' );
	}

	/**
	 * Feature flags the admin uses to decide what it may offer.
	 *
	 * @return array<string, bool>
	 */
	private static function capabilities(): array {
		/**
		 * Feature flags the admin uses to decide what it may offer.
		 *
		 * A filter, not an action: this is an array, and PHP passes arrays by
		 * value. Deliberately generic — every premium unlock flips a key here
		 * rather than inventing its own flag.
		 *
		 * @since 1.1.0
		 * @param array<string, bool> $capabilities Map of capability key => enabled.
		 */
		return (array) apply_filters( 'wpactpro_sr_capabilities', array() );
	}

	/**
	 * Paginated value search for condition pickers (20/page + `more` flag), and
	 * label resolution for already-selected values via `include`.
	 */
	public function lookup( WP_REST_Request $request ): WP_REST_Response {
		$sources = $this->lookup_sources();
		$kind    = (string) $request->get_param( 'kind' );

		if ( ! isset( $sources[ $kind ] ) ) {
			return new WP_REST_Response(
				array(
					'results' => array(),
					'more'    => false,
				),
				200
			);
		}

		$args = array(
			'search'  => (string) $request->get_param( 'search' ),
			// max() already floors this at 1, so a missing or non-numeric param
			// casting to 0 needs no separate default.
			'page'    => max( 1, (int) $request->get_param( 'page' ) ),
			'include' => array_filter( array_map( 'trim', explode( ',', (string) $request->get_param( 'include' ) ) ) ),
		);

		$result = (array) call_user_func( $sources[ $kind ], $args );

		return new WP_REST_Response(
			array(
				'results' => $result['results'] ?? array(),
				'more'    => ! empty( $result['more'] ),
			),
			200
		);
	}

	/**
	 * Kind => callable map for the /lookup endpoint's value sources.
	 *
	 * @return array<string, callable>
	 */
	private function lookup_sources(): array {
		$sources = array(
			'product'        => array( $this, 'lookup_products' ),
			'category'       => array( $this, 'lookup_category_terms' ),
			'tag'            => array( $this, 'lookup_tag_terms' ),
			'shipping_class' => array( $this, 'lookup_shipping_class_terms' ),
		);

		/**
		 * Register add-on /lookup value sources.
		 *
		 * A filter, not an action: $sources is an array, and PHP passes arrays
		 * by value, so a listener could not mutate one handed to do_action().
		 *
		 * The capability check on the /lookup route (self::permission())
		 * applies uniformly to every source in this map — a registered source
		 * cannot widen who is allowed to read the endpoint.
		 *
		 * Each callable receives array{ search: string, page: int, include: string[] }
		 * and must return array{ results: array<int, array{ value: mixed, label: string }>, more: bool }.
		 *
		 * @since 1.0.0
		 * @param array<string, callable> $sources Map of lookup kind => callable.
		 */
		return (array) apply_filters( 'wpactpro_sr_lookup_sources', $sources );
	}

	/** @return array{ results: array<int, array{ value: int, label: string }>, more: bool } */
	private function lookup_products( array $args ): array {
		$per_page = 20;
		$include  = array_map( 'intval', $args['include'] );

		$query = array(
			'orderby' => 'title',
			'order'   => 'ASC',
		);
		if ( array() !== $include ) {
			/*
			 * Resolving labels for values a rule already holds, which is a
			 * different job from searching and needs different rules.
			 *
			 * Status is not restricted to publish. A product saved into a rule
			 * and later unpublished still has to show its name, or the chip
			 * renders the bare id forever and the merchant cannot tell what
			 * they picked — or that anything is wrong.
			 *
			 * It is also uncapped. Slicing to $per_page here silently left
			 * every value past the twentieth showing as a raw id. The coupon
			 * source was fixed for exactly this; products had the same defect.
			 */
			$query['include'] = $include;
			$query['limit']   = -1;
			$query['status']  = array( 'publish', 'draft', 'pending', 'private' );

			$items = array();
			foreach ( wc_get_products( $query ) as $product ) {
				$items[] = array(
					'value' => $product->get_id(),
					'label' => $product->get_name(),
				);
			}

			return array(
				'results' => $items,
				'more'    => false,
			);
		}

		$query['status'] = 'publish';
		$query['s']      = $args['search'];
		$query['limit']  = $per_page + 1;
		$query['page']   = $args['page'];

		$products = wc_get_products( $query );
		$items    = array();
		foreach ( array_slice( $products, 0, $per_page ) as $product ) {
			$items[] = array(
				'value' => $product->get_id(),
				'label' => $product->get_name(),
			);
		}

		return array(
			'results' => $items,
			'more'    => count( $products ) > $per_page,
		);
	}

	/** @return array{ results: array<int, array{ value: int, label: string }>, more: bool } */
	private function lookup_category_terms( array $args ): array {
		return $this->lookup_terms( 'product_cat', $args, false );
	}

	/** @return array{ results: array<int, array{ value: int, label: string }>, more: bool } */
	private function lookup_tag_terms( array $args ): array {
		return $this->lookup_terms( 'product_tag', $args, false );
	}

	/** @return array{ results: array<int, array{ value: string, label: string }>, more: bool } */
	private function lookup_shipping_class_terms( array $args ): array {
		return $this->lookup_terms( 'product_shipping_class', $args, true );
	}

	/**
	 * Shared query body for the term-backed sources (category, shipping_class).
	 *
	 * @return array{ results: array<int, array{ value: mixed, label: string }>, more: bool }
	 */
	private function lookup_terms( string $taxonomy, array $args, bool $by_slug ): array {
		$per_page = 20;
		$include  = $args['include'];

		$query = array(
			'taxonomy'   => $taxonomy,
			'hide_empty' => false,
			'orderby'    => 'name',
		);
		if ( array() !== $include ) {
			if ( $by_slug ) {
				$query['slug'] = array_map( 'sanitize_title', $include );
			} else {
				$query['include'] = array_map( 'intval', $include );
			}
		} else {
			$query['search'] = $args['search'];
			$query['number'] = $per_page + 1;
			$query['offset'] = ( $args['page'] - 1 ) * $per_page;
		}

		$terms = get_terms( $query );
		$terms = is_array( $terms ) ? $terms : array();
		$items = array();
		foreach ( array_slice( $terms, 0, $per_page ) as $term ) {
			$items[] = array(
				'value' => $by_slug ? $term->slug : $term->term_id,
				'label' => $term->name,
			);
		}

		return array(
			'results' => $items,
			'more'    => count( $terms ) > $per_page,
		);
	}
}
