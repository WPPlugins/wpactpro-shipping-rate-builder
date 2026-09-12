<?php
namespace WPActpro\ShippingRules\Rest;

use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;
use WPActpro\ShippingRules\Database\RuleRepository;
use WPActpro\ShippingRules\Domain\RuleDocumentSanitizer;

/**
 * /wpactpro-shipping-rate-builder/v1/rules — thin transport over repository +
 * sanitizer. All validation lives in RuleDocumentSanitizer (doc 09: no
 * duplicated validation).
 */
final class RulesController {
	public const NS = 'wpactpro-shipping-rate-builder/v1';

	private RuleRepository $repository;
	private RuleDocumentSanitizer $sanitizer;

	public function __construct( RuleRepository $repository, RuleDocumentSanitizer $sanitizer ) {
		$this->repository = $repository;
		$this->sanitizer  = $sanitizer;
	}

	public function permission(): bool {
		return current_user_can( 'manage_woocommerce' );
	}

	public function register_routes(): void {
		register_rest_route(
			self::NS,
			'/rules',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'list_rules' ),
					'permission_callback' => array( $this, 'permission' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'create' ),
					'permission_callback' => array( $this, 'permission' ),
				),
			)
		);
		register_rest_route(
			self::NS,
			'/rules/reorder',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'reorder' ),
				'permission_callback' => array( $this, 'permission' ),
			)
		);
		register_rest_route(
			self::NS,
			'/rules/(?P<id>\d+)',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'get_rule' ),
					'permission_callback' => array( $this, 'permission' ),
				),
				array(
					'methods'             => 'PUT',
					'callback'            => array( $this, 'update' ),
					'permission_callback' => array( $this, 'permission' ),
				),
				array(
					'methods'             => WP_REST_Server::DELETABLE,
					'callback'            => array( $this, 'delete' ),
					'permission_callback' => array( $this, 'permission' ),
				),
			)
		);
		register_rest_route(
			self::NS,
			'/rules/(?P<id>\d+)/duplicate',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'duplicate' ),
				'permission_callback' => array( $this, 'permission' ),
			)
		);
	}

	public function list_rules(): WP_REST_Response {
		$rows = array_map(
			static function ( array $row ): array {
				$row['invalid'] = null === $row['document'];
				return $row;
			},
			$this->repository->get_all()
		);
		/**
		 * Filters the rule rows the admin list receives.
		 *
		 * Lets premium code decorate rows with analysis the free build does not
		 * compute — reachability warnings, for one — without the controller
		 * knowing what those are.
		 *
		 * @since 1.5.0
		 *
		 * @param array $rows Rule rows, in evaluation order.
		 */
		$rows = (array) apply_filters( 'wpactpro_sr_rule_rows', $rows );

		return new WP_REST_Response( $rows, 200 );
	}

	/** @return WP_REST_Response|WP_Error */
	public function create( WP_REST_Request $request ) {
		$result = $this->sanitizer->sanitize( (array) $request->get_json_params() );
		if ( array() !== $result['errors'] ) {
			return $this->invalid( $result['errors'] );
		}
		$id = $this->repository->insert( $result['document'] );
		return new WP_REST_Response( array( 'id' => $id ), 201 );
	}

	/** @return WP_REST_Response|WP_Error */
	public function get_rule( WP_REST_Request $request ) {
		$row = $this->repository->find( (int) $request['id'] );
		if ( null === $row ) {
			return $this->not_found();
		}
		$row['invalid'] = null === $row['document'];
		return new WP_REST_Response( $row, 200 );
	}

	/** @return WP_REST_Response|WP_Error */
	public function update( WP_REST_Request $request ) {
		$id = (int) $request['id'];
		if ( null === $this->repository->find( $id ) ) {
			return $this->not_found();
		}
		$result = $this->sanitizer->sanitize( (array) $request->get_json_params() );
		if ( array() !== $result['errors'] ) {
			return $this->invalid( $result['errors'] );
		}
		$this->repository->update( $id, $result['document'] );
		return new WP_REST_Response( array( 'id' => $id ), 200 );
	}

	/** @return WP_REST_Response|WP_Error */
	public function delete( WP_REST_Request $request ) {
		$id = (int) $request['id'];
		if ( null === $this->repository->find( $id ) ) {
			return $this->not_found();
		}
		$this->repository->delete( $id );
		return new WP_REST_Response( null, 204 );
	}

	/** @return WP_REST_Response|WP_Error */
	public function duplicate( WP_REST_Request $request ) {
		$new_id = $this->repository->duplicate( (int) $request['id'] );
		if ( null === $new_id ) {
			return $this->not_found();
		}
		return new WP_REST_Response( array( 'id' => $new_id ), 201 );
	}

	public function reorder( WP_REST_Request $request ): WP_REST_Response {
		$ids = array_map( 'intval', (array) ( $request->get_json_params()['ids'] ?? array() ) );
		$this->repository->reorder( $ids );
		return new WP_REST_Response( array( 'ids' => $ids ), 200 );
	}

	private function invalid( array $fields ): WP_Error {
		return new WP_Error(
			'wpactpro_sr_invalid',
			__( 'The rule couldn’t be saved — please fix the highlighted fields.', 'wpactpro-shipping-rate-builder' ),
			array(
				'status' => 400,
				'fields' => $fields,
			)
		);
	}

	private function not_found(): WP_Error {
		return new WP_Error( 'wpactpro_sr_not_found', __( 'Rule not found.', 'wpactpro-shipping-rate-builder' ), array( 'status' => 404 ) );
	}
}
