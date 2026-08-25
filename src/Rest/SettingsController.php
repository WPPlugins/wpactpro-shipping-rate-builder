<?php
namespace WPActpro\ShippingRules\Rest;

use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;
use WPActpro\ShippingRules\Settings\Sanitizer;

/** GET/PUT /settings — whole-document semantics (doc 10). */
final class SettingsController {
	private Sanitizer $sanitizer;

	public function __construct( Sanitizer $sanitizer ) {
		$this->sanitizer = $sanitizer;
	}

	public function permission(): bool {
		return current_user_can( 'manage_woocommerce' );
	}

	public function register_routes(): void {
		register_rest_route(
			RulesController::NS,
			'/settings',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'get_settings' ),
					'permission_callback' => array( $this, 'permission' ),
				),
				array(
					'methods'             => 'PUT',
					'callback'            => array( $this, 'put_settings' ),
					'permission_callback' => array( $this, 'permission' ),
				),
			)
		);
	}

	public function get_settings(): WP_REST_Response {
		return new WP_REST_Response( $this->sanitizer->sanitize( (array) get_option( 'wpactpro_sr_settings', array() ) ), 200 );
	}

	public function put_settings( WP_REST_Request $request ): WP_REST_Response {
		$settings = $this->sanitizer->sanitize( (array) $request->get_json_params() );
		update_option( 'wpactpro_sr_settings', $settings, false );
		return new WP_REST_Response( $settings, 200 );
	}
}
