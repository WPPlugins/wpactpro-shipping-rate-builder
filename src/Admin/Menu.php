<?php
namespace WPActpro\ShippingRules\Admin;

use WPActpro\ShippingRules\Domain\Condition\Registry;
use WPActpro\ShippingRules\Rest\MetaController;
use WPActpro\ShippingRules\Settings\Sanitizer;

/**
 * The plugin's screen: a section of WooCommerce → Settings → Shipping, next to
 * Shipping zones and Classes, plus its assets, loaded ONLY on that section
 * (doc 13 asset policy). Boot payload mirrors GET /meta so first paint is
 * data-complete (doc 11).
 *
 * A Shipping section rather than a menu item or a Settings tab of its own:
 * merchants already manage shipping there, and the WooCommerce Marketplace
 * asks extensions to put settings where the matching WooCommerce settings
 * live rather than adding to the admin menu.
 */
final class Menu {
	/**
	 * The section id — the `section=` value in the screen's URL.
	 *
	 * A constant, and the only literal copy of it. The two editions carry
	 * different slugs, and when one was still generated from the other the slug
	 * was rewritten at build time: the menu registration was rewritten, a second
	 * copy embedded in `'admin.php?page=…'` was not, and activating the plugin
	 * redirected to a menu that did not exist. One identifier, one home.
	 *
	 * Build the URL with url(); never re-type the slug.
	 */
	public const SLUG = 'wpactpro-shipping-rate-builder';

	/** The WooCommerce settings tab the section lives under. */
	private const TAB = 'shipping';

	/** The custom settings field type that renders the app's mount point. */
	private const FIELD_TYPE = 'wpactpro_sr_app';

	private Registry $conditions;

	private Sanitizer $sanitizer;

	/** @var array<string, \WPActpro\ShippingRules\Contracts\ResolutionMode> */
	private array $resolution_modes;

	public function __construct( Registry $conditions, Sanitizer $sanitizer, array $resolution_modes ) {
		$this->conditions       = $conditions;
		$this->sanitizer        = $sanitizer;
		$this->resolution_modes = $resolution_modes;
	}

	/** The screen's URL: WooCommerce → Settings → Shipping → Rate builder. */
	public static function url(): string {
		return admin_url( 'admin.php?page=wc-settings&tab=' . self::TAB . '&section=' . self::SLUG );
	}

	public function register(): void {
		add_filter( 'woocommerce_get_sections_' . self::TAB, array( $this, 'add_section' ) );
		add_filter( 'woocommerce_get_settings_' . self::TAB, array( $this, 'section_settings' ), 10, 2 );
		add_action( 'woocommerce_admin_field_' . self::FIELD_TYPE, array( $this, 'render' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( WPACTPRO_SR_FILE ), array( $this, 'action_links' ) );
		add_filter( 'plugin_row_meta', array( $this, 'row_meta' ), 10, 2 );
		add_action( 'admin_page_access_denied', array( $this, 'redirect_legacy_url' ) );
		add_action( 'load-woocommerce_page_wc-settings', array( $this, 'redirect_legacy_tab' ) );
	}

	/**
	 * Send the 1.9.2 address, a WooCommerce → Settings tab of its own, to the
	 * Shipping section that replaced it.
	 */
	public function redirect_legacy_tab(): void {
		// Read-only routing check; nothing is saved.
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$tab = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : '';

		if ( self::SLUG !== $tab ) {
			return;
		}

		wp_safe_redirect( self::url() );
		exit;
	}

	/**
	 * Send the screen's pre-1.9.2 address to its new home.
	 *
	 * Until 1.9.2 the screen was a WooCommerce submenu at
	 * admin.php?page=wpactpro-shipping-rate-builder. That page is no longer
	 * registered, so WordPress would answer a bookmark of it with "Sorry, you
	 * are not allowed to access this page". admin_page_access_denied fires just
	 * before that error, and only for an unregistered or forbidden page.
	 */
	public function redirect_legacy_url(): void {
		// Read-only routing check; nothing is saved.
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';

		if ( self::SLUG !== $page || ! current_user_can( 'manage_woocommerce' ) ) {
			return;
		}

		wp_safe_redirect( self::url() );
		exit;
	}

	/**
	 * Add a Settings link to this plugin's row on the Plugins screen.
	 *
	 * Prepended rather than appended so it sits ahead of Deactivate, matching
	 * where WordPress core puts it everywhere else.
	 *
	 * @param array<int|string, string> $links Existing action links as HTML.
	 * @return array<int|string, string>
	 */
	public function action_links( array $links ): array {
		array_unshift(
			$links,
			'<a href="' . esc_url( self::url() ) . '">' . esc_html__( 'Settings', 'wpactpro-shipping-rate-builder' ) . '</a>'
		);

		/**
		 * Filter the plugin's action links on the Plugins screen.
		 *
		 * @since 1.9.0
		 * @param array $links Action links as HTML.
		 */
		return (array) apply_filters( 'wpactpro_sr_plugin_action_links', $links );
	}

	/**
	 * Add Documentation and Support links under the plugin's description on the
	 * Plugins screen — the secondary actions next to the Settings link.
	 *
	 * @param array<int|string, string> $links Row meta links as HTML.
	 * @param string                    $file  Plugin basename of the row.
	 * @return array<int|string, string>
	 */
	public function row_meta( array $links, string $file ): array {
		if ( plugin_basename( WPACTPRO_SR_FILE ) !== $file ) {
			return $links;
		}

		$links['docs']    = '<a href="' . esc_url( Links::DOCS_URL ) . '" target="_blank" rel="noopener noreferrer">' . esc_html__( 'Documentation', 'wpactpro-shipping-rate-builder' ) . '</a>';
		$links['support'] = '<a href="' . esc_url( Links::SUPPORT_URL ) . '" target="_blank" rel="noopener noreferrer">' . esc_html__( 'Support', 'wpactpro-shipping-rate-builder' ) . '</a>';

		return $links;
	}

	/**
	 * List the screen under Shipping, after WooCommerce's own sections.
	 *
	 * @param array<string, string> $sections Shipping sections, id => label.
	 * @return array<string, string>
	 */
	public function add_section( array $sections ): array {
		$sections[ self::SLUG ] = __( 'Rate builder', 'wpactpro-shipping-rate-builder' );
		return $sections;
	}

	/**
	 * The section's "settings": one field of a custom type, which WooCommerce
	 * renders through the woocommerce_admin_field_{type} action. It has no id,
	 * so WooCommerce's form save never reads or writes an option for it.
	 *
	 * @param array<int, array<string, mixed>> $settings        Settings for the current section.
	 * @param string                           $current_section The section being shown.
	 * @return array<int, array<string, mixed>>
	 */
	public function section_settings( $settings, $current_section = '' ) {
		if ( self::SLUG !== $current_section ) {
			return $settings;
		}

		return array( array( 'type' => self::FIELD_TYPE ) );
	}

	/** True on WooCommerce → Settings → Shipping → Rate builder. */
	private static function is_screen( string $hook_suffix ): bool {
		// Read-only routing check on a core admin screen; nothing is saved.
		// phpcs:disable WordPress.Security.NonceVerification.Recommended
		$tab     = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : '';
		$section = isset( $_GET['section'] ) ? sanitize_key( wp_unslash( $_GET['section'] ) ) : '';
		// phpcs:enable WordPress.Security.NonceVerification.Recommended

		return 'woocommerce_page_wc-settings' === $hook_suffix && self::TAB === $tab && self::SLUG === $section;
	}

	public function render(): void {
		// The app saves through the REST API with its own Save buttons, so
		// WooCommerce's form-post Save button would do nothing here.
		$GLOBALS['hide_save_button'] = true; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- WooCommerce's documented switch for its settings Save button.

		// wc-settings-prevent-change-event opts the app out of WooCommerce's
		// "unsaved changes" prompt, which watches every input on a settings
		// screen. It would fire after any edit, even one the app had already
		// saved. The app guards its own unsaved rule drafts.
		echo '<div class="wpsr-wrap wc-settings-prevent-change-event"><div id="wpactpro-sr-admin"></div></div>';
	}

	public function enqueue( string $hook_suffix ): void {
		if ( ! self::is_screen( $hook_suffix ) ) {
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
					'docs'    => Links::DOCS_URL,
					'support' => Links::SUPPORT_URL,
					'meta'    => MetaController::payload( $this->conditions, $this->sanitizer, $this->resolution_modes ),
				)
			) . ';',
			'before'
		);
	}
}
