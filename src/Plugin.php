<?php
namespace WPActpro\ShippingRules;

use WPActpro\ShippingRules\Database\Migrator;
use WPActpro\ShippingRules\Database\RuleRepository;
use WPActpro\ShippingRules\Domain\Condition\Registry;
use WPActpro\ShippingRules\Domain\Cost\Calculator;
use WPActpro\ShippingRules\Domain\Resolution\PriorityOnly;
use WPActpro\ShippingRules\Domain\Resolution\ShowAll;
use WPActpro\ShippingRules\Domain\RuleEngine;
use WPActpro\ShippingRules\Framework\Container;
use WPActpro\ShippingRules\Integration\CartContextFactory;
use WPActpro\ShippingRules\Integration\RatesFilter;
use WPActpro\ShippingRules\Integration\ShippingMethod;

/**
 * Composition root. Builds the container; boot() adds WordPress hooks.
 */
final class Plugin {
	private static ?Plugin $instance = null;

	private Container $container;

	public static function instance(): Plugin {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	private function __construct() {
		$this->container = new Container();
		$this->register_services();
	}

	public function container(): Container {
		return $this->container;
	}

	private function register_services(): void {
		$c = $this->container;
		$c->set(
			'conditions',
			static function () {
				$registry = Registry::with_core_types();

				/**
				 * Register add-on condition types.
				 *
				 * Fired inside the factory, not on a later action, because
				 * RuleDocumentSanitizer snapshots schemas at construction — a type
				 * registered after that would render but fail validation.
				 *
				 * The Registry is an object, so listeners mutate it in place.
				 *
				 * @since 1.0.0
				 * @param Registry $registry
				 */
				do_action( 'wpactpro_sr_register_conditions', $registry );

				return $registry;
			}
		);
		$c->set(
			'calculator',
			static function () {
				// The divisor lives in settings; the domain stays free of I/O.
				return new Calculator(
					static function (): float {
						$settings = (array) get_option( 'wpactpro_sr_settings', array() );
						return (float) ( $settings['dim_divisor'] ?? 0 );
					}
				);
			}
		);
		$c->set(
			'engine',
			static function ( Container $c ) {
				return new RuleEngine( $c->get( 'conditions' ), $c->get( 'calculator' ) );
			}
		);
		$c->set(
			'repository',
			static function () {
				global $wpdb;
				return new RuleRepository( $wpdb );
			}
		);
		$c->set(
			'context_factory',
			static function () {
				return new CartContextFactory();
			}
		);
		$c->set(
			'rates_filter',
			static function () {
				return new RatesFilter();
			}
		);
		$c->set(
			'sanitizer',
			static function ( Container $c ) {
				return new \WPActpro\ShippingRules\Domain\RuleDocumentSanitizer( $c->get( 'conditions' )->schemas() );
			}
		);
		$c->set(
			'settings_sanitizer',
			static function ( Container $c ) {
				return new \WPActpro\ShippingRules\Settings\Sanitizer(
					array_keys( $c->get( 'resolution_modes' ) )
				);
			}
		);
		$c->set(
			'resolution_modes',
			static function () {
				$registry = array();
				foreach ( array( new ShowAll(), new PriorityOnly() ) as $mode ) {
					$registry[ $mode->get_key() ] = $mode;
				}

				/**
				 * Register add-on resolution modes.
				 *
				 * A filter, not an action: this is an array, and PHP passes arrays by
				 * value, so a listener could not mutate one handed to do_action().
				 *
				 * @since 1.0.0
				 * @param array<string, \WPActpro\ShippingRules\Contracts\ResolutionMode> $registry
				 */
				return (array) apply_filters( 'wpactpro_sr_resolution_modes', $registry );
			}
		);
		$c->set(
			'resolution',
			static function ( Container $c ) {
				$modes    = $c->get( 'resolution_modes' );
				$settings = get_option( 'wpactpro_sr_settings', array() );
				$key      = (string) ( $settings['resolution_mode'] ?? 'show_all' );

				// A stored key can name a mode that is no longer registered — the
				// add-on was deactivated. Fall back rather than fatal at checkout.
				return $modes[ $key ] ?? new ShowAll();
			}
		);
	}

	public function boot(): void {
		/*
		 * Registers languages/ as a search path for this text domain.
		 *
		 * Not redundant with wordpress.org's auto-loading. Core's just-in-time
		 * loader only looks in WP_LANG_DIR/plugins, WP_LANG_DIR/themes, and
		 * paths registered by this call (WP_Textdomain_Registry::
		 * get_paths_for_domain), so without it the bundled .mo files are never
		 * read — and the premium build, which wordpress.org does not
		 * distribute, would have no translations at all.
		 *
		 * WP_LANG_DIR is searched first, so a community translation from
		 * translate.wordpress.org still wins over the bundled one.
		 */
		load_plugin_textdomain(
			'wpactpro-shipping-rate-builder',
			false,
			dirname( plugin_basename( WPACTPRO_SR_FILE ) ) . '/languages'
		);

		add_action(
			'admin_init',
			static function () {
				( new Migrator() )->maybe_install();
			}
		);

		// With a package, WooCommerce loads only zone-instance methods; a global
		// method must self-register on this action to run for every package.
		add_action(
			'woocommerce_load_shipping_methods',
			static function () {
				WC()->shipping()->register_shipping_method( new ShippingMethod() );
			}
		);

		// WooCommerce serves cached package rates (session, keyed on package +
		// the 'shipping' transient version) — rule/settings edits must bump that
		// version or carts keep showing rates calculated before the change.
		$flush_wc_rates = static function () {
			if ( class_exists( \WC_Cache_Helper::class ) ) {
				\WC_Cache_Helper::get_transient_version( 'shipping', true );
			}
		};
		add_action( 'wpactpro_sr_rules_changed', $flush_wc_rates );
		add_action( 'update_option_wpactpro_sr_settings', $flush_wc_rates );

		$container = $this->container;
		add_filter(
			'woocommerce_package_rates',
			static function ( $rates, $package ) use ( $container ) {
				return $container->get( 'rates_filter' )->filter( (array) $rates, (array) $package );
			},
			10,
			2
		);

		if ( is_admin() ) {
			( new Admin\Menu( $this->container->get( 'conditions' ), $this->container->get( 'settings_sanitizer' ), $this->container->get( 'resolution_modes' ) ) )->register();
		}

		( new Frontend\ProgressBar( $this->container->get( 'repository' ) ) )->register();
		( new Frontend\RateDetails() )->register();
		( new Integration\Multilingual( $this->container->get( 'repository' ) ) )->register();

		add_action(
			'rest_api_init',
			function () {
				( new Rest\RulesController( $this->container->get( 'repository' ), $this->container->get( 'sanitizer' ) ) )->register_routes();
				( new Rest\MetaController( $this->container->get( 'conditions' ), $this->container->get( 'settings_sanitizer' ), $this->container->get( 'resolution_modes' ) ) )->register_routes();
				( new Rest\SettingsController( $this->container->get( 'settings_sanitizer' ) ) )->register_routes();
				( new Rest\SimulateController( $this->container->get( 'repository' ), $this->container->get( 'engine' ), $this->container->get( 'resolution' ) ) )->register_routes();
			}
		);

		if ( defined( 'WP_CLI' ) && WP_CLI ) {
			\WP_CLI::add_command( 'wpactpro-sr rules', new Cli\RulesCommand( $this->container ) );
		}

		/**
		 * The plugin is fully booted.
		 *
		 * For general attachment — assets, settings, admin screens. NOT for
		 * condition registration: use wpactpro_sr_register_conditions, which
		 * fires early enough for the sanitizer to see the result.
		 *
		 * @since 1.0.0
		 * @param Container $container
		 */
		do_action( 'wpactpro_sr_loaded', $this->container );
	}
}
