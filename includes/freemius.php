<?php

/**
 * Freemius bootstrap.
 *
 * Its own file so the WooCommerce.com build can drop it wholesale. That build
 * carries no licensing SDK — the Marketplace runs its own and will not accept a
 * competing one — so bin/build.sh removes both freemius/ and this file, and
 * verify_woo() fails the build if either survives.
 *
 * Kept out of the main plugin file for the same reason: a reviewer grepping for
 * fs_dynamic_init should find nothing, not find it dormant behind a guard.
 *
 * @package WPActpro\ShippingRules
 */
defined( 'ABSPATH' ) || exit;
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
                    'is_require_payment' => false,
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