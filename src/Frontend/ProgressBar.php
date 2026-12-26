<?php
namespace WPActpro\ShippingRules\Frontend;

use WPActpro\ShippingRules\Database\RuleRepository;
use WPActpro\ShippingRules\Domain\FreeShippingThreshold;

/**
 * Free-shipping progress bar — the only frontend surface the free core adds.
 * Classic stack: Woo hooks, printed inside the cart form so the cart's own
 * AJAX updates replace it, plus a cart fragment for mini-carts that load
 * wc-cart-fragments (doc 15 path 1); shortcode as the
 * page-builder escape hatch (path 3). Idempotent single node; zero assets when
 * disabled or no threshold exists (doc 13). Blocks integration: deferred,
 * recorded in readme.
 */
final class ProgressBar {
	/**
	 * The "nothing to show" marker. Callers compare against it with ===, so it
	 * is returned verbatim and never routed through wp_kses() — a normalising
	 * pass that altered so much as an attribute quote would break every one of
	 * those comparisons silently, printing an empty bar on every page instead
	 * of rendering nothing.
	 */
	private const EMPTY_MARKUP = '<div id="wpactpro-sr-progress"></div>';

	private RuleRepository $repository;

	public function __construct( RuleRepository $repository ) {
		$this->repository = $repository;
	}

	public function register(): void {
		// Inside the cart form, not before it: the classic cart's AJAX
		// updates (quantity, remove, restore, shipping calculator) replace
		// .woocommerce-cart-form and nothing above it. The fragment below only
		// reaches pages that load wc-cart-fragments, which WooCommerce 7.8+
		// does only for the legacy Cart widget.
		add_action( 'woocommerce_before_cart_table', array( $this, 'render' ) );
		add_action( 'woocommerce_review_order_before_payment', array( $this, 'render' ) );
		add_filter( 'woocommerce_add_to_cart_fragments', array( $this, 'fragment' ) );
		add_shortcode( 'wpactpro_sr_progress_bar', array( $this, 'shortcode' ) );
		// Blocks cart/checkout: classic hooks never fire there. Injecting INSIDE
		// the block wrapper (not before the content) makes the bar inherit the
		// block's own width/alignment (alignwide etc.) on any theme, and also
		// covers block-theme templates where the cart isn't page content at all.
		add_filter( 'render_block_woocommerce/cart', array( $this, 'inject_into_block' ) );
		add_filter( 'render_block_woocommerce/checkout', array( $this, 'inject_into_block' ) );
	}

	/** @param string $block_content Rendered block HTML. */
	public function inject_into_block( string $block_content ): string {
		if ( is_admin() ) {
			return $block_content;
		}
		$html = $this->html();
		if ( self::EMPTY_MARKUP === $html || false !== strpos( $block_content, 'wpactpro-sr-progress' ) ) {
			return $block_content;
		}
		$this->enqueue_style();
		$this->enqueue_block_updater();
		// First child of the block wrapper → same width/alignment as the block.
		$injected = preg_replace( '/(<div\b[^>]*>)/', '$1' . $html, $block_content, 1 );
		return null === $injected ? $html . $block_content : $injected;
	}

	private function enqueue_block_updater(): void {
		$asset_file = WPACTPRO_SR_DIR . 'build/progress-frontend.asset.php';
		if ( ! file_exists( $asset_file ) ) {
			return;
		}
		// The path is built from a plugin constant and points at the generated
		// wp-scripts manifest, so no user input reaches it.
		$asset = require $asset_file; // phpcs:ignore WordPressVIPMinimum.Files.IncludingFile.UsingVariable
		wp_enqueue_script(
			'wpactpro-sr-progress',
			plugins_url( 'build/progress-frontend.js', WPACTPRO_SR_FILE ),
			array_merge( $asset['dependencies'], array( 'wp-data' ) ),
			$asset['version'],
			true
		);
		wp_add_inline_script(
			'wpactpro-sr-progress',
			'window.wpactproSRProgress = ' . wp_json_encode(
				array(
					'threshold'     => $this->threshold(),
					// Flags given explicitly: PHP 8.1 changed the default from
					// ENT_COMPAT to ENT_QUOTES|ENT_SUBSTITUTE|ENT_HTML401, so
					// an implicit call decodes differently depending on the
					// host's PHP — the same store could show a different
					// currency symbol on two servers. ENT_SUBSTITUTE also means
					// a malformed entity becomes U+FFFD rather than an empty
					// string, so the symbol never silently disappears.
					'symbol'        => html_entity_decode( get_woocommerce_currency_symbol(), ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8' ),
					/* translators: %s: formatted amount remaining. */
					'textRemaining' => __( 'Add %s more for free shipping', 'wpactpro-shipping-rate-builder' ),
					'textUnlocked'  => __( '🎉 You’ve unlocked free shipping', 'wpactpro-shipping-rate-builder' ),
				)
			) . ';',
			'before'
		);
	}

	private function enabled(): bool {
		$settings = (array) get_option( 'wpactpro_sr_settings', array() );
		return ! isset( $settings['progress_bar'] ) || ! empty( $settings['progress_bar'] );
	}

	private function threshold(): ?float {
		$documents = array();
		foreach ( $this->repository->get_active_rules() as $rule ) {
			$documents[] = array(
				'status'     => 'active',
				'conditions' => $rule->conditions(),
				'cost'       => $rule->cost(),
			);
		}
		return FreeShippingThreshold::threshold( $documents );
	}

	public function html(): string {
		if ( ! $this->enabled() || null === WC()->cart || WC()->cart->is_empty() ) {
			return self::EMPTY_MARKUP;
		}
		$threshold = $this->threshold();
		if ( null === $threshold ) {
			return self::EMPTY_MARKUP;
		}

		// Tax-exclusive, same basis as the rule engine (CartContextFactory sums
		// line_subtotal) and the Store API updater (total_items) — the bar must
		// never promise free shipping the engine won't grant.
		$subtotal  = (float) WC()->cart->get_subtotal();
		$remaining = max( 0.0, $threshold - $subtotal );
		$percent   = $threshold > 0 ? min( 100, (int) round( ( $subtotal / $threshold ) * 100 ) ) : 100;

		if ( $remaining > 0 ) {
			$message = sprintf(
				/* translators: %s: formatted amount remaining. */
				esc_html__( 'Add %s more for free shipping', 'wpactpro-shipping-rate-builder' ),
				wp_kses_post( wc_price( $remaining ) )
			);
		} else {
			$message = esc_html__( '🎉 You’ve unlocked free shipping', 'wpactpro-shipping-rate-builder' );
		}

		// Sanitise AFTER the filter, not before. The value handed to listeners is
		// already escaped, but a listener may return anything, and the result is
		// interpolated straight into the markup below. wp_kses_post keeps the
		// benign inline formatting a merchant might legitimately add.
		/**
		 * Filters the progress bar message HTML.
		 *
		 * @since 0.3.0
		 * @param string $message   Escaped message HTML.
		 * @param float  $remaining Amount remaining (0 when unlocked).
		 * @param float  $threshold Free-shipping threshold.
		 */
		$message = wp_kses_post( apply_filters( 'wpactpro_sr_progress_bar_message', $message, $remaining, $threshold ) );

		$markup = '<div id="wpactpro-sr-progress" class="wpactpro-sr-progress' . ( $remaining <= 0 ? ' is-unlocked' : '' ) . '" role="status">'
			. '<span class="wpactpro-sr-progress__text">' . $message . '</span>'
			. '<span class="wpactpro-sr-progress__track" aria-hidden="true"><span class="wpactpro-sr-progress__fill" style="width:' . (int) $percent . '%"></span></span>'
			. '</div>';

		// Escape once, here, rather than at each exit. html() feeds four
		// consumers -- render() echoes it, fragment() ships it to Woo's cart
		// fragments (which innerHTML it), shortcode() returns it into
		// the_content, and inject_into_block() splices it into block output.
		// Escaping per-consumer means the next consumer added is unescaped by
		// default; escaping at the source means it cannot be.
		return wp_kses( $markup, self::allowed_html() );
	}

	public function render(): void {
		$html = $this->html();
		if ( self::EMPTY_MARKUP === $html ) {
			return; // Nothing to show; keep the page untouched (doc 13).
		}
		$this->enqueue_style();
		echo wp_kses( $html, self::allowed_html() );
	}

	/** @param array $fragments Cart fragments. */
	public function fragment( array $fragments ): array {
		$fragments['#wpactpro-sr-progress'] = $this->html();
		return $fragments;
	}

	public function shortcode(): string {
		$this->enqueue_style();
		return $this->html();
	}

	private function enqueue_style(): void {
		if ( wp_style_is( 'wpactpro-sr-progress', 'enqueued' ) ) {
			return;
		}
		wp_register_style( 'wpactpro-sr-progress', false, array(), WPACTPRO_SR_VERSION );
		wp_enqueue_style( 'wpactpro-sr-progress' );
		// Theme-neutral on purpose (doc 15: never depend on a specific theme):
		// colors derive from the theme's own text color (currentColor) and
		// translucent grays, so the bar blends with any theme — classic or
		// block, light or dark — without shipping a palette of our own.
		wp_add_inline_style(
			'wpactpro-sr-progress',
			'.wpactpro-sr-progress{box-sizing:border-box;margin:0 0 1.5em;padding:14px 18px;border-radius:12px;background:rgba(128,128,128,.09);font-size:.95em;line-height:1.5;color:inherit}'
			. '.wpactpro-sr-progress:empty{display:none}'
			// Block checkout renders the bar inside its two-column flex layout;
			// a full-width flex basis keeps it on its own row above both columns.
			. '.wc-block-components-sidebar-layout>.wpactpro-sr-progress{flex:0 0 100%;max-width:100%}'
			. '.wpactpro-sr-progress__text{display:block;font-weight:500}'
			. '.wpactpro-sr-progress__text .woocommerce-Price-amount{font-weight:700}'
			. '.wpactpro-sr-progress__track{display:block;height:8px;margin-top:10px;border-radius:999px;background:rgba(128,128,128,.22);overflow:hidden}'
			. '.wpactpro-sr-progress__fill{display:block;height:100%;border-radius:999px;background:currentColor;opacity:.85;transition:width .35s ease;min-width:8px}'
			. '.wpactpro-sr-progress.is-unlocked{background:rgba(0,133,74,.09)}'
			. '.wpactpro-sr-progress.is-unlocked .wpactpro-sr-progress__fill{background:#00854a;opacity:1}'
			. '.wpactpro-sr-progress.is-unlocked .wpactpro-sr-progress__text{color:#00854a;font-weight:600}'
		);
	}

	/**
	 * The only markup this bar ever emits.
	 *
	 * Narrower than wp_kses_post(), and deliberately includes `style` on the
	 * fill span — that inline width is what draws the progress, and a generic
	 * post-content allowlist would strip it.
	 *
	 * @return array<string, array<string, bool>>
	 */
	private static function allowed_html(): array {
		$span = array(
			'class'       => true,
			'style'       => true,
			'aria-hidden' => true,
		);

		return array(
			'div'    => array(
				'id'    => true,
				'class' => true,
				'role'  => true,
			),
			'span'   => $span,
			'strong' => array( 'class' => true ),
			'em'     => array( 'class' => true ),
			'br'     => array(),
			'bdi'    => array( 'class' => true ),
		);
	}
}
