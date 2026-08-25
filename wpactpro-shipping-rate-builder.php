<?php

/**
 * Plugin Name:       Advanced Shipping Rate Builder – Table Rate, Conditional & Weight Based Shipping
 * Plugin URI:        https://wordpress.org/plugins/wpactpro-shipping-rate-builder/
 * Description:       Table rate, conditional and weight based shipping rules for WooCommerce. Visual rule builder, rate simulator and free-shipping progress bar.
 * Version:           1.1.0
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
 * WC tested up to:   11.0.1
 *
 * @package WPActpro\ShippingRules
 */
defined( 'ABSPATH' ) || exit;
define( 'WPACTPRO_SR_VERSION', '1.1.0' );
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
spl_autoload_register( static function ( $class_name ) {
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
        require $path;
        // phpcs:ignore WordPressVIPMinimum.Files.IncludingFile.UsingVariable
    }
} );
/*
 * Freemius licensing.
 *
 * Ships in BOTH builds: the wordpress.org package keeps the SDK (that is how
 * Freemius's org-compliant mode works), and the premium package adds the
 * gatekeeper secret that unlocks the paid code paths.
 *
 * Three guards, each load-bearing:
 *
 * 1. The function is DEFINED ONLY IF THE SDK IS ON DISK. Defining it
 *    unconditionally and requiring the SDK inside would satisfy the
 *    function_exists() check in Pro\License while fataling the moment anything
 *    called it. With this ordering, a missing SDK means the function does not
 *    exist, License::is_active() takes its default branch, and the plugin runs.
 * 2. An empty public key aborts init. fs_dynamic_init() with a blank key does
 *    not fail loudly — it half-initialises and reports nobody as paying, which
 *    reads as "every customer's licence lapsed."
 * 3. The gatekeeper is read from a constant defined in an untracked file, never
 *    a literal here. It is a credential: a literal enters git history, where
 *    deleting it later does not retract it. bin/build.sh aborts the free build
 *    if one appears, so it cannot reach wordpress.org either way.
 *
 * The name is wpactpro_sr_fs(), NOT the wsrb_fs() in Freemius's generated
 * snippet: Pro\License looks up this exact symbol, and a mismatch silently
 * unlocks every premium feature for everyone instead of erroring.
 */
/*
 * The gatekeeper secret, when this is a premium tree. Untracked (it is a
 * credential) and excluded from the free build by .distignore; bin/build.sh
 * re-stages it for the pro target and aborts the free build if it appears.
 */
if ( file_exists( WPACTPRO_SR_DIR . 'freemius-gatekeeper.php' ) ) {
    require_once WPACTPRO_SR_DIR . 'freemius-gatekeeper.php';
}
define( 'WPACTPRO_SR_FS_ID', '37438' );
define( 'WPACTPRO_SR_FS_PUBLIC_KEY', 'pk_9b505f0d3b440ab7380754f1f3833' );
if ( !function_exists( 'wpactpro_sr_fs' ) && '' !== WPACTPRO_SR_FS_PUBLIC_KEY && file_exists( WPACTPRO_SR_DIR . 'freemius/start.php' ) ) {
    /**
     * The Freemius SDK instance.
     *
     * @return \Freemius
     */
    function wpactpro_sr_fs() {
        global $wpactpro_sr_fs;
        if ( !isset( $wpactpro_sr_fs ) ) {
            require_once WPACTPRO_SR_DIR . 'freemius/start.php';
            $wpactpro_sr_fs = fs_dynamic_init( array(
                'id'               => WPACTPRO_SR_FS_ID,
                'slug'             => 'wpactpro-shipping-rate-builder',
                'type'             => 'plugin',
                'public_key'       => WPACTPRO_SR_FS_PUBLIC_KEY,
                'is_premium'       => false,
                'premium_suffix'   => '( Premium )',
                'has_addons'       => false,
                'has_paid_plans'   => true,
                'is_org_compliant' => true,
                'trial'            => array(
                    'days'               => 3,
                    'is_require_payment' => true,
                ),
                'menu'             => array(
                    'slug'    => 'wpactpro-shipping-rate-builder',
                    'support' => false,
                    'parent'  => array(
                        'slug' => 'woocommerce',
                    ),
                ),
                'is_live'          => true,
            ) );
        }
        return $wpactpro_sr_fs;
    }

    wpactpro_sr_fs();
    /**
     * Fires once the Freemius SDK is initialised.
     *
     * Premium code that needs a licence decision at load time hooks this rather
     * than calling wpactpro_sr_fs() directly, which may not exist.
     *
     * @since 1.1.0
     */
    do_action( 'wpactpro_sr_fs_loaded' );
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
add_action( 'before_woocommerce_init', static function () {
    if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', __FILE__, true );
    }
} );
register_activation_hook( __FILE__, array(\WPActpro\ShippingRules\Admin\Onboarding::class, 'on_activation') );
add_action( 'plugins_loaded', static function () {
    if ( !class_exists( 'WooCommerce' ) ) {
        add_action( 'admin_notices', static function () {
            echo '<div class="notice notice-error"><p>' . esc_html__( 'WPActpro Shipping Rate Builder requires WooCommerce to be installed and active.', 'wpactpro-shipping-rate-builder' ) . '</p></div>';
        } );
        return;
    }
    \WPActpro\ShippingRules\Plugin::instance()->boot();
} );