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

		$ctx = new CartContext(
			(float) ( $cart['subtotal'] ?? 0 ),
			(float) ( $cart['weight'] ?? 0 ),
			(int) ( $cart['items'] ?? 1 ),
			(array) ( $cart['product_ids'] ?? array() ),
			(array) ( $cart['category_ids'] ?? array() ),
			(array) ( $cart['shipping_classes'] ?? array() )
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
				'trace'   => $trace,
				'outcome' => array(
					'rates'           => $rates,
					'resolution_mode' => $this->resolution->get_key(),
					'hidden_others'   => $hidden_others,
				),
			),
			200
		);
	}
}
