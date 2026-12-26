<?php
namespace WPActpro\ShippingRules\Rest;

use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;
use WPActpro\ShippingRules\Contracts\ResolutionMode;
use WPActpro\ShippingRules\Database\RuleRepository;
use WPActpro\ShippingRules\Domain\CartContext;
use WPActpro\ShippingRules\Domain\InvalidRuleConfig;
use WPActpro\ShippingRules\Domain\Rule;
use WPActpro\ShippingRules\Domain\RuleEngine;

/**
 * POST /simulate — the simulator IS the engine (doc 05): the exact same
 * RuleEngine evaluates a synthetic CartContext, and the response explains
 * every rule, including the ones that did not run and why.
 */
final class SimulateController {
	private RuleRepository $repository;
	private RuleEngine $engine;
	private ResolutionMode $resolution;

	public function __construct( RuleRepository $repository, RuleEngine $engine, ResolutionMode $resolution ) {
		$this->repository = $repository;
		$this->engine     = $engine;
		$this->resolution = $resolution;
	}

	public function permission(): bool {
		return current_user_can( 'manage_woocommerce' );
	}

	public function register_routes(): void {
		register_rest_route(
			RulesController::NS,
			'/simulate',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'simulate' ),
				'permission_callback' => array( $this, 'permission' ),
			)
		);
	}

	public function simulate( WP_REST_Request $request ): WP_REST_Response {
		$body    = (array) $request->get_json_params();
		$cart    = (array) ( $body['cart'] ?? array() );
		$zone_id = (int) ( $body['zone_id'] ?? 0 );

		// A category the test cart gives a subtotal is in the cart, exactly as
		// it would be at checkout — so "contains category" agrees with
		// "category subtotal" without the merchant entering it twice.
		$category_subtotals = array_filter(
			array_map( 'floatval', (array) ( $cart['category_subtotals'] ?? array() ) ),
			static function ( $amount ) {
				return $amount > 0;
			}
		);

		$category_ids = array_unique(
			array_merge(
				array_map( 'intval', (array) ( $cart['category_ids'] ?? array() ) ),
				array_map( 'intval', array_keys( $category_subtotals ) )
			)
		);

		$ctx = new CartContext(
			(float) ( $cart['subtotal'] ?? 0 ),
			(float) ( $cart['weight'] ?? 0 ),
			(int) ( $cart['items'] ?? 1 ),
			// Chosen variations are products in the cart too, as at checkout.
			array_merge( (array) ( $cart['product_ids'] ?? array() ), array_map( 'intval', (array) ( $cart['variation_ids'] ?? array() ) ) ),
			$category_ids,
			(array) ( $cart['shipping_classes'] ?? array() )
		);
		// Without this, the synthetic cart's volume/longest-side/missing-items
		// stay at their zero-value defaults and a dimensional rule can never be
		// exercised from the Simulator — see with_dimensions()'s own docblock
		// for why this is a wither rather than extra constructor arguments.
		$ctx = $ctx->with_dimensions(
			(float) ( $cart['volume'] ?? 0 ),
			(float) ( $cart['max_dimension'] ?? 0 ),
			(array) ( $cart['missing_dimensions'] ?? array() )
		);
		// Same reasoning as with_dimensions() above: without this, a
		// destination condition could never be exercised from the Simulator.
		$ctx = $ctx->with_customer( (int) ( $cart['customer_id'] ?? 0 ) );
		$ctx = $ctx->with_tags( (array) ( $cart['tag_ids'] ?? array() ) );
		$ctx = $ctx->with_attribute_terms( (array) ( $cart['attribute_term_ids'] ?? array() ) );
		// The test cart states each category's subtotal directly, as a
		// category id => amount map; one line per category is what a real
		// cart with those totals would contribute.
		$lines = array();
		foreach ( $category_subtotals as $category_id => $amount ) {
			$lines[] = array(
				'categories' => array( (int) $category_id ),
				'subtotal'   => $amount,
			);
		}
		$ctx = $ctx->with_lines( $lines );
		$ctx = $ctx->with_destination(
			(string) ( $cart['postcode'] ?? '' ),
			(string) ( $cart['city'] ?? '' ),
			(string) ( $cart['country'] ?? '' )
		);

		$trace    = array();
		$eligible = array();

		foreach ( $this->repository->get_all() as $row ) {
			if ( null === $row['document'] ) {
				$trace[] = array(
					'rule_id'     => $row['id'],
					'title'       => sprintf(
						/* translators: %d: rule id. */
						__( 'Rule #%d', 'wpactpro-shipping-rate-builder' ),
						$row['id']
					),
					'matched'     => false,
					'skip_reason' => 'invalid',
				);
				continue;
			}
			try {
				$rule = Rule::from_document( $row['id'], $row['document'] );
			} catch ( InvalidRuleConfig $e ) {
				$trace[] = array(
					'rule_id'     => $row['id'],
					'title'       => (string) ( $row['document']['title'] ?? '' ),
					'matched'     => false,
					'skip_reason' => 'invalid',
				);
				continue;
			}
			if ( ! $rule->applies_to_zone( $zone_id ) ) {
				$trace[] = array(
					'rule_id'     => $rule->id(),
					'title'       => $rule->title(),
					'matched'     => false,
					'skip_reason' => 'zone',
				);
				continue;
			}
			$eligible[] = $rule;
		}

		$result = $this->engine->evaluate( $eligible, $ctx );
		// Merge engine trace rows (inactive / condition_failed / error / matched).
		$trace = array_merge( $trace, $result->trace() );

		$resolved      = $this->resolution->resolve( $result->matched() );
		$hidden_others = false;
		$rates         = array();
		foreach ( $resolved as $match ) {
			$rates[] = array(
				'rule_id' => $match['rule']->id(),
				'label'   => $match['rule']->label(),
				'cost'    => $match['cost'],
			);
			if ( $match['rule']->hides_others() ) {
				$hidden_others = true;
			}
		}

		return new WP_REST_Response(
			array(
				'trace'              => $trace,
				'outcome'            => array(
					'rates'           => $rates,
					'resolution_mode' => $this->resolution->get_key(),
					'hidden_others'   => $hidden_others,
				),
				// Names of cart items that blocked a dimensional condition
				// from running, so the Simulator can say which product to
				// fix instead of a rule silently never firing.
				'missing_dimensions' => $result->missing_dimensions(),
			),
			200
		);
	}
}
