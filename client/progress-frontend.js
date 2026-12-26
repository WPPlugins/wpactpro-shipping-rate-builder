/**
 * Progress bar live-updater for the Blocks stack (doc 15 path 2, lightweight
 * bridge): subscribes to the Store API cart data store and refreshes the
 * server-rendered #wpactpro-sr-progress node on every cart change. No React,
 * ~1 KB; the classic cart re-renders the bar with its own form instead and
 * never loads this.
 */
/* global wpactproSRProgress */
( function () {
	var config = window.wpactproSRProgress;
	if ( ! config || ! config.threshold ) {
		return;
	}
	var threshold = Number( config.threshold );

	function format( amount, code ) {
		try {
			return new Intl.NumberFormat( undefined, {
				style: 'currency',
				currency: code || 'USD',
			} ).format( amount );
		} catch ( e ) {
			return ( config.symbol || '' ) + amount.toFixed( 2 );
		}
	}

	/**
	 * Whether the Store API cart has actually been fetched.
	 *
	 * Load-bearing: until it resolves, `getCartData()` returns a DEFAULT cart
	 * with `itemsCount: 0`, which is indistinguishable from a genuinely empty
	 * one. Acting on that count hides the bar on first paint and it never comes
	 * back, because nothing afterwards re-shows it.
	 *
	 * @return {boolean} True when the count can be trusted.
	 */
	function cartResolved() {
		var core = window.wp.data.select( 'core/data' );
		if ( ! core || ! core.hasFinishedResolution ) {
			// Older @wordpress/data without the resolution API — assume
			// resolved rather than leaving the bar permanently hidden.
			return true;
		}
		return !! core.hasFinishedResolution( 'wc/store/cart', 'getCartData' );
	}

	function update() {
		var node = document.getElementById( 'wpactpro-sr-progress' );
		if ( ! node || ! window.wp || ! window.wp.data ) {
			return;
		}
		var store = window.wp.data.select( 'wc/store/cart' );
		if ( ! store || ! store.getCartTotals ) {
			return;
		}
		// Leave the server-rendered markup untouched until the cart is known.
		if ( ! cartResolved() ) {
			return;
		}

		/*
		 * Read the item count defensively.
		 *
		 * `getItemsCount` does not exist on every WooCommerce Blocks version,
		 * and `getCartData()` can throw depending on the store's shape. The
		 * previous code assumed both, so a throw left the bar stuck at whatever
		 * the first run had set — in practice permanently hidden, because the
		 * first run happens before the cart resolves and reads a count of 0.
		 *
		 * null means "cannot tell": leave the server-rendered markup alone
		 * rather than guessing the cart is empty.
		 */
		var itemsCount = null;
		try {
			if ( store.getItemsCount ) {
				itemsCount = Number( store.getItemsCount() );
			} else if ( store.getCartData ) {
				// The store camelCases cart data (itemsCount), unlike the
				// Store API's REST response (items_count). Reading only
				// items_count found no count on a real block cart, so the bar
				// never moved after first paint. Both are read: the REST
				// name costs nothing and covers older Blocks versions.
				var data = store.getCartData();
				if ( data && typeof data.itemsCount !== 'undefined' ) {
					itemsCount = Number( data.itemsCount );
				} else if ( data && typeof data.items_count !== 'undefined' ) {
					itemsCount = Number( data.items_count );
				}
			}
		} catch ( e ) {
			itemsCount = null;
		}

		if ( null === itemsCount || isNaN( itemsCount ) ) {
			return;
		}

		// Hide the bar entirely when the cart is empty — never promise free
		// shipping on an empty cart.
		if ( ! itemsCount ) {
			node.style.display = 'none';
			return;
		}
		node.style.display = '';

		var totals;
		try {
			totals = store.getCartTotals();
		} catch ( e ) {
			return;
		}
		if ( ! totals ) {
			return;
		}
		/*
		 * `|| 2` would be wrong here: zero-decimal currencies (JPY, KRW) report
		 * currency_minor_unit: 0, which is falsy, so they were silently treated
		 * as 2-decimal and every amount came out 100× too small — ¥50 read as
		 * ¥0.50. Check for absence, not falsiness.
		 */
		var minorUnit = Number( totals.currency_minor_unit );
		if ( isNaN( minorUnit ) ) {
			minorUnit = 2;
		}
		var subtotal = Number( totals.total_items || 0 ) / Math.pow( 10, minorUnit );
		var remaining = Math.max( 0, threshold - subtotal );
		var percent = threshold > 0 ? Math.min( 100, Math.round( ( subtotal / threshold ) * 100 ) ) : 100;

		var text = node.querySelector( '.wpactpro-sr-progress__text' );
		var fill = node.querySelector( '.wpactpro-sr-progress__fill' );
		if ( text ) {
			text.textContent =
				remaining > 0
					? config.textRemaining.replace( '%s', format( remaining, totals.currency_code ) )
					: config.textUnlocked;
		}
		if ( fill ) {
			fill.style.width = percent + '%';
		}
		node.classList.toggle( 'is-unlocked', remaining <= 0 );
	}

	function boot() {
		if ( window.wp && window.wp.data && window.wp.data.subscribe ) {
			window.wp.data.subscribe( update );
			update();
		}
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', boot );
	} else {
		boot();
	}
} )();
