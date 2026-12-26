<?php
/**
 * Plugin Name:       Advanced Shipping Rate Builder – Table Rate, Conditional and Weight Based Shipping
 * Plugin URI:        https://wordpress.org/plugins/wpactpro-shipping-rate-builder/
 * Description:       Table rate, conditional and weight based shipping rules for WooCommerce. Visual rule builder, rate simulator and free-shipping progress bar.
 * Version:           1.11.0
 * Requires at least: 6.2
 * Requires PHP:      7.4
 * Requires Plugins:  woocommerce
 * Author:            actpro
 * Author URI:        https://profiles.wordpress.org/actpro/
 * License:           GPL v2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       wpactpro-shipping-rate-builder
 * Domain Path:       /languages
 * WC requires at least: 7.0
 * WC tested up to:   11.4.1
 *
 * Freemius strips these from the free version it generates. Without the tag
 * the free zip kept all of addon/ and the gatekeeper secret.
 *
  *
 * @package WPActpro\ShippingRules
 */

defined( 'ABSPATH' ) || exit;

define( 'WPACTPRO_SR_VERSION', '1.11.0' );
define( 'WPACTPRO_SR_FILE', __FILE__ );
define( 'WPACTPRO_SR_DIR', plugin_dir_path( __FILE__ ) );

/*
 * PSR-4 autoloader for this plugin's own classes.
 *
 * Deliberately hand-written rather than Composer's. The plugin has no runtime
 * dependencies — composer.json requires nothing but a PHP version — so the
 * whole of vendor/ existed only to autoload src/, and shipping ~46 KB of
 * Composer machinery to do what a dozen lines do is weight users pay for
 * nothing. Dropping it also removes an entire class of release mistake: there
 * is no vendor/ in the package, so no dev dependency can ever leak into one.
 *
 * Composer is still used for development (PHPUnit, PHPCS) — it just does not
 * ship.
 */
spl_autoload_register(
	static function ( $class_name ) {
		$prefix = 'WPActpro\\ShippingRules\\';
		$length = strlen( $prefix );

		if ( 0 !== strncmp( $prefix, $class_name, $length ) ) {
			return;
		}

		$relative = substr( $class_name, $length );

		// Reject anything that could climb out of src/ before touching the
		// filesystem. Class names cannot legally contain these, so this is
		// belt-and-braces against a caller passing something exotic.
		if ( false !== strpos( $relative, '..' ) ) {
			return;
		}

		$path = __DIR__ . '/src/' . str_replace( '\\', '/', $relative ) . '.php';

		// The path is built from a namespace this plugin owns, under its own
		// directory, and is validated above — no user input reaches it.
		if ( is_readable( $path ) ) {
			require $path; // phpcs:ignore WordPressVIPMinimum.Files.IncludingFile.UsingVariable
		}
	}
);

/*
 * Freemius licensing, when this build carries it. Absent from the
 * WooCommerce.com package, which uses the Marketplace's own licensing — with no
 * wpactpro_sr_fs() to ask, Pro\License::is_active() takes its default branch
 * and every premium feature registers unlocked.
 */
if ( file_exists( WPACTPRO_SR_DIR . 'includes/freemius.php' ) ) {
	require_once WPACTPRO_SR_DIR . 'includes/freemius.php';
}

/*
 * Uninstall cleanup. Loaded at file scope, not inside a hook:
 * register_uninstall_hook() must run on every request for WordPress to remember
 * the callback, and Freemius's after_uninstall has to be attached before the
 * SDK acts. Required after the Freemius block above so function_exists(
 * 'wpactpro_sr_fs' ) is already true in a premium build.
 */
require_once WPACTPRO_SR_DIR . 'includes/uninstall.php';

/*
 * Premium features live in addon/, which the free build strips entirely.
 * Required here rather than on a hook so the add-on's add_action calls land
 * before the condition registry first resolves. In the free build this
 * file_exists() is simply false and the plugin never notices.
 */
if ( file_exists( WPACTPRO_SR_DIR . 'addon/addon.php' ) ) {
	require_once WPACTPRO_SR_DIR . 'addon/addon.php';
}

add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', __FILE__, true );
		}
	}
);

register_activation_hook( __FILE__, array( \WPActpro\ShippingRules\Admin\Onboarding::class, 'on_activation' ) );

add_action(
	'plugins_loaded',
	static function () {
		if ( ! class_exists( 'WooCommerce' ) ) {
			add_action(
				'admin_notices',
				static function () {
					echo '<div class="notice notice-error"><p>' .
					esc_html__( 'Advanced Shipping Rate Builder requires WooCommerce to be installed and active.', 'wpactpro-shipping-rate-builder' ) .
					'</p></div>';
				}
			);
			return;
		}
		\WPActpro\ShippingRules\Plugin::instance()->boot();
	}
);
