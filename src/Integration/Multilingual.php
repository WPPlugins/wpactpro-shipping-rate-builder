<?php
namespace WPActpro\ShippingRules\Integration;

use WPActpro\ShippingRules\Database\RuleRepository;

/**
 * WPML and Polylang support for the text a rule shows shoppers: its label,
 * delivery time and description.
 *
 * Written once against WPML's string hooks (wpml_register_single_string and
 * wpml_translate_single_string). Polylang implements both and stores what is
 * registered through them, so the same code serves it. With neither plugin
 * active, nothing is registered and the translate filter returns the text
 * unchanged.
 *
 * Translation happens when the rate is read (WooCommerce's rate getters), not
 * when it is calculated. WooCommerce caches calculated rates per cart, so text
 * translated at calculation time would stay in the previous language after a
 * shopper switches; read-time translation is right for classic, Blocks and
 * the Store API alike.
 *
 * @since 1.11.0
 */
final class Multilingual {
	/** The group translators see in WPML String Translation and Polylang. */
	public const CONTEXT = 'Shipping rate rules';

	/** The string names registered last time, so deleted rules can be unregistered. */
	public const OPTION = 'wpactpro_sr_i18n_strings';

	private RuleRepository $repository;

	public function __construct( RuleRepository $repository ) {
		$this->repository = $repository;
	}

	public function register(): void {
		add_action( 'wpactpro_sr_rules_changed', array( $this, 'sync' ) );
		add_action( 'admin_init', array( $this, 'maybe_initial_sync' ) );
		add_filter( 'woocommerce_shipping_rate_label', array( $this, 'translate_label' ), 10, 2 );
		add_filter( 'woocommerce_shipping_rate_description', array( $this, 'translate_description' ), 10, 2 );
		add_filter( 'woocommerce_shipping_rate_delivery_time', array( $this, 'translate_delivery_time' ), 10, 2 );
	}

	/**
	 * Registers rules saved before a multilingual plugin was active. Runs once:
	 * after that, every rule change keeps the strings current through sync().
	 */
	public function maybe_initial_sync(): void {
		if ( false === get_option( self::OPTION ) ) {
			$this->sync();
		}
	}

	/**
	 * Registers every rule's text and unregisters strings whose rule, or whose
	 * text, is gone.
	 */
	public function sync(): void {
		if ( ! has_action( 'wpml_register_single_string' ) ) {
			return;
		}

		$current = array();
		foreach ( $this->repository->get_all() as $row ) {
			$current += $this->strings_for( (int) $row['id'], (array) ( $row['document'] ?? array() ) );
		}

		foreach ( $current as $name => $value ) {
			/**
			 * WPML's (and Polylang's) action for registering a translatable string.
			 *
			 * @since 1.11.0
			 *
			 * @param string $context Group shown to translators.
			 * @param string $name    Unique name within the group.
			 * @param string $value   Original text.
			 */
			do_action( 'wpml_register_single_string', self::CONTEXT, $name, $value );
		}

		$previous = (array) get_option( self::OPTION, array() );
		if ( function_exists( 'icl_unregister_string' ) ) {
			foreach ( array_diff( $previous, array_keys( $current ) ) as $stale ) {
				icl_unregister_string( self::CONTEXT, $stale );
			}
		}

		update_option( self::OPTION, array_keys( $current ), false );
	}

	/**
	 * @param mixed $label Rate label.
	 * @param mixed $rate  The rate being read.
	 * @return mixed
	 */
	public function translate_label( $label, $rate ) {
		return $this->translate( $label, $rate, 'label' );
	}

	/**
	 * @param mixed $description Rate description.
	 * @param mixed $rate        The rate being read.
	 * @return mixed
	 */
	public function translate_description( $description, $rate ) {
		return $this->translate( $description, $rate, 'description' );
	}

	/**
	 * @param mixed $delivery_time Rate delivery time.
	 * @param mixed $rate          The rate being read.
	 * @return mixed
	 */
	public function translate_delivery_time( $delivery_time, $rate ) {
		return $this->translate( $delivery_time, $rate, 'delivery_time' );
	}

	/**
	 * The strings one rule shows shoppers, keyed by registered name. The label
	 * falls back to the rule name exactly as Domain\Rule does, because that is
	 * the text the shopper sees. Blank fields show nothing, so they are left out.
	 *
	 * @param int   $id  Rule ID.
	 * @param array $doc Rule document.
	 * @return array<string, string>
	 */
	private function strings_for( int $id, array $doc ): array {
		$display = (array) ( $doc['display'] ?? array() );
		$label   = (string) ( $display['label'] ?? '' );
		$values  = array(
			'label'         => '' !== $label ? $label : (string) ( $doc['title'] ?? '' ),
			'description'   => (string) ( $display['description'] ?? '' ),
			'delivery_time' => (string) ( $display['delivery_time'] ?? '' ),
		);

		$strings = array();
		foreach ( $values as $field => $value ) {
			if ( '' !== $value ) {
				$strings[ self::name( $id, $field ) ] = $value;
			}
		}
		return $strings;
	}

	/**
	 * @param mixed  $value Text being read.
	 * @param mixed  $rate  The rate it belongs to.
	 * @param string $field label, description or delivery_time.
	 * @return mixed
	 */
	private function translate( $value, $rate, string $field ) {
		if ( ! is_string( $value ) || '' === $value || ! $rate instanceof \WC_Shipping_Rate ) {
			return $value;
		}
		// Merchants manage rules in their own language. Admin AJAX is let through
		// because themes use it for cart fragments on the storefront.
		if ( is_admin() && ! wp_doing_ajax() ) {
			return $value;
		}
		if ( 'wpactpro_sr' !== $rate->get_method_id() ) {
			return $value;
		}

		$rule_id = (int) substr( (string) $rate->get_id(), strlen( 'wpactpro_sr:' ) );
		if ( $rule_id <= 0 ) {
			return $value;
		}

		/**
		 * WPML's (and Polylang's) filter returning a registered string in the
		 * current language, or the original when it has no translation.
		 *
		 * @since 1.11.0
		 *
		 * @param string $value   Original text.
		 * @param string $context Group it was registered in.
		 * @param string $name    Name it was registered under.
		 */
		$translated = apply_filters( 'wpml_translate_single_string', $value, self::CONTEXT, self::name( $rule_id, $field ) );
		return is_string( $translated ) && '' !== $translated ? $translated : $value;
	}

	private static function name( int $rule_id, string $field ): string {
		return "rule {$rule_id} {$field}";
	}
}
