<?php
namespace WPActpro\ShippingRules\Admin;

use WPActpro\ShippingRules\Domain\Condition\Registry;
use WPActpro\ShippingRules\Rest\MetaController;
use WPActpro\ShippingRules\Settings\Sanitizer;

/**
 * WooCommerce submenu + assets, loaded ONLY on our screen (doc 13 asset policy).
 * Boot payload mirrors GET /meta so first paint is data-complete (doc 11).
 */
final class Menu {
	private Registry $conditions;

	private Sanitizer $sanitizer;

	/** @var array<string, \WPActpro\ShippingRules\Contracts\ResolutionMode> */
	private array $resolution_modes;

	private string $hook_suffix = '';

	public function __construct( Registry $conditions, Sanitizer $sanitizer, array $resolution_modes ) {
		$this->conditions       = $conditions;
		$this->sanitizer        = $sanitizer;
		$this->resolution_modes = $resolution_modes;
	}

	public function register(): void {
		add_action( 'admin_menu', array( $this, 'add_menu' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue' ) );
	}

	public function add_menu(): void {
		$this->hook_suffix = (string) add_submenu_page(
			'woocommerce',
			__( 'Shipping Rate Builder', 'wpactpro-shipping-rate-builder' ),
			__( 'Shipping Rate Builder', 'wpactpro-shipping-rate-builder' ),
			'manage_woocommerce',
			'wpactpro-shipping-rate-builder',
			array( $this, 'render' )
		);
	}

	public function render(): void {
		// Same shell as the Estimated Delivery Date plugin: a real .wrap > h1
		// gives WordPress a title anchor and standard admin margins, and the
		// wp-header-end marker relocates other plugins' notices above the app.
		echo '<div class="wrap wpsr-wrap">';
		echo '<h1 class="screen-reader-text">' . esc_html__( 'Shipping Rate Builder', 'wpactpro-shipping-rate-builder' ) . '</h1>';
		echo '<hr class="wp-header-end">';
		echo '<div id="wpactpro-sr-admin"></div>';
		echo '</div>';
	}

	public function enqueue( string $hook_suffix ): void {
		if ( '' === $this->hook_suffix || $hook_suffix !== $this->hook_suffix ) {
			return;
		}
		$asset_file = WPACTPRO_SR_DIR . 'build/index.asset.php';
		if ( ! file_exists( $asset_file ) ) {
			return;
		}
		// The path is built from a plugin constant and points at the generated
		// wp-scripts manifest, so no user input reaches it.
		$asset = require $asset_file; // phpcs:ignore WordPressVIPMinimum.Files.IncludingFile.UsingVariable
		wp_enqueue_script(
			'wpactpro-sr-admin',
			plugins_url( 'build/index.js', WPACTPRO_SR_FILE ),
			$asset['dependencies'],
			$asset['version'],
			true
		);
		// Without this, __() in the JS bundle never receives locale data.
		wp_set_script_translations(
			'wpactpro-sr-admin',
			'wpactpro-shipping-rate-builder',
			WPACTPRO_SR_DIR . 'languages'
		);
		$style_path = WPACTPRO_SR_DIR . 'build/style-index.css';
		if ( file_exists( $style_path ) ) {
			wp_enqueue_style(
				'wpactpro-sr-admin',
				plugins_url( 'build/style-index.css', WPACTPRO_SR_FILE ),
				array( 'wp-components' ),
				$asset['version']
			);
			wp_style_add_data( 'wpactpro-sr-admin', 'rtl', 'replace' );
		} else {
			wp_enqueue_style( 'wp-components' );
		}
		wp_add_inline_script(
			'wpactpro-sr-admin',
			'window.wpactproSR = ' . wp_json_encode(
				array(
					'root'    => esc_url_raw( rest_url( 'wpactpro-shipping-rate-builder/v1' ) ),
					'nonce'   => wp_create_nonce( 'wp_rest' ),
					'version' => WPACTPRO_SR_VERSION,
					'meta'    => MetaController::payload( $this->conditions, $this->sanitizer, $this->resolution_modes ),
				)
			) . ';',
			'before'
		);
	}
}
