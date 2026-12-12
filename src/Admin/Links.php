<?php
namespace WPActpro\ShippingRules\Admin;

/**
 * Every outbound link the plugin shows, in one place.
 *
 * This is the one file that differs between the two editions, apart from
 * the slug and the licensing SDK. The WooCommerce.com edition must link to
 * WooCommerce.com; this edition, distributed through WordPress.org, links to
 * the plugin's directory page and to the author's own documentation and
 * support.
 */
final class Links {
	/** The plugin's page in the WordPress.org directory. */
	public const PRODUCT_URL = 'https://wordpress.org/plugins/wpactpro-shipping-rate-builder/';

	/** This plugin's documentation on wpactpro.com, starting at its getting-started guide. */
	public const DOCS_URL = 'https://wpactpro.com/docs/shipping-getting-started/';

	/** Support contact — the same wpactpro.com page the other wpactpro plugins link to. */
	public const SUPPORT_URL = 'https://wpactpro.com/contact/';
}
