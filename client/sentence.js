/**
 * ruleSentence( doc, meta ) — the live plain-language restatement of a rule
 * (doc 11: the single strongest anti-confusion device). One generator, used by
 * the builder header AND dashboard rows so they can never disagree.
 */

import { __, _n, sprintf } from '@wordpress/i18n';

import { groupsFrom, effectiveGroups } from './conditionGroups';

const OPERATOR_TEXT = {
	over: () => __( 'is over', 'wpactpro-shipping-rate-builder' ),
	under: () => __( 'is under', 'wpactpro-shipping-rate-builder' ),
	at_least: () => __( 'is at least', 'wpactpro-shipping-rate-builder' ),
	at_most: () => __( 'is at most', 'wpactpro-shipping-rate-builder' ),
	between: () => __( 'is between', 'wpactpro-shipping-rate-builder' ),
};

// Plural-aware nouns for the set (contains) conditions.
const NOUN = {
	product: ( count ) => _n( 'product', 'products', count, 'wpactpro-shipping-rate-builder' ),
	category: ( count ) => _n( 'category', 'categories', count, 'wpactpro-shipping-rate-builder' ),
	shipping_class: ( count ) => _n( 'shipping class', 'shipping classes', count, 'wpactpro-shipping-rate-builder' ),
};

const METRIC_LABEL = {
	item_quantity: () => __( 'item count', 'wpactpro-shipping-rate-builder' ),
	cart_weight: () => __( 'cart weight', 'wpactpro-shipping-rate-builder' ),
	cart_subtotal: () => __( 'cart subtotal', 'wpactpro-shipping-rate-builder' ),
};

function money( amount, meta ) {
	const symbol = meta?.currency?.symbol || '$';
	return `${ symbol }${ Number( amount || 0 ).toFixed( 2 ) }`;
}

function conditionText( condition, meta ) {
	const schema = meta?.schemas?.[ condition.type ];
	const kind = schema?.value?.kind;

	// "Contains" conditions read naturally, not as "label + operator + value".
	if ( NOUN[ kind ] ) {
		const values = Array.isArray( condition.value ) ? condition.value : [];
		const count = values.length;
		const noun = NOUN[ kind ]( count || 1 );
		if ( condition.operator === 'not_in' ) {
			return count <= 1
				? sprintf(
					/* translators: %s: "product", "category" or "shipping class". */
					__( 'the cart doesn’t contain the selected %s', 'wpactpro-shipping-rate-builder' ),
					noun
				)
				: sprintf(
					/* translators: 1: number of selections, 2: "products", "categories" or "shipping classes". */
					__( 'the cart contains none of the %1$d selected %2$s', 'wpactpro-shipping-rate-builder' ),
					count,
					noun
				);
		}
		return count <= 1
			? sprintf(
				/* translators: %s: "product", "category" or "shipping class". */
				__( 'the cart contains the selected %s', 'wpactpro-shipping-rate-builder' ),
				noun
			)
			: sprintf(
				/* translators: 1: number of selections, 2: "products", "categories" or "shipping classes". */
				__( 'the cart contains any of the %1$d selected %2$s', 'wpactpro-shipping-rate-builder' ),
				count,
				noun
			);
	}

	// "the subtotal of the 2 selected categories is at least €1,500.00".
	if ( kind === 'category_money' ) {
		const value = condition.value || {};
		const count = Array.isArray( value.categories ) ? value.categories.length : 0;
		const op = OPERATOR_TEXT[ condition.operator ]
			? OPERATOR_TEXT[ condition.operator ]()
			: condition.operator;
		const amount =
			condition.operator === 'between' && Array.isArray( value.amount )
				? sprintf(
					/* translators: 1: lower bound, 2: upper bound. */
					__( '%1$s and %2$s', 'wpactpro-shipping-rate-builder' ),
					money( value.amount[ 0 ], meta ),
					money( value.amount[ 1 ], meta )
				)
				: money( value.amount, meta );
		return count <= 1
			? sprintf(
				/* translators: 1: comparison such as "is at least", 2: amount. */
				__( 'the subtotal of the selected category %1$s %2$s', 'wpactpro-shipping-rate-builder' ),
				op,
				amount
			)
			: sprintf(
				/* translators: 1: number of categories, 2: comparison such as "is at least", 3: amount. */
				__( 'the subtotal of the %1$d selected categories %2$s %3$s', 'wpactpro-shipping-rate-builder' ),
				count,
				op,
				amount
			);
	}

	// Numeric conditions: "cart weight is over 20 kg". The label comes from the
	// server schema, which is already translated in PHP.
	const label = ( schema?.label || condition.type ).toLowerCase();
	const op = OPERATOR_TEXT[ condition.operator ]
		? OPERATOR_TEXT[ condition.operator ]()
		: condition.operator;
	let value = condition.value;
	// select/multiselect/lookup: resolve slugs to their schema-supplied labels
	// so a role or lookup id reads as "Wholesale, Retail", not "wholesale,retail"
	// (or worse, "[object Object]"). Values with no matching option fall back
	// to the raw value rather than disappearing.
	if ( kind === 'multiselect' || kind === 'select' || kind === 'lookup' ) {
		const opts = schema?.value?.options || [];
		const list = ( Array.isArray( value ) ? value : [ value ] )
			.map( ( v ) => opts.find( ( o ) => String( o.value ) === String( v ) )?.label ?? v );
		value = list.join( ', ' );
	} else if ( kind === 'date' || kind === 'time' || kind === 'text' ) {
		// date/time/text "between" pairs may have an empty or missing endpoint
		// (a range still being edited); drop blanks instead of printing
		// "undefined" so a partial range still reads cleanly.
		value = Array.isArray( value )
			? value.filter( ( v ) => v !== null && v !== undefined && v !== '' ).join( '–' )
			: String( value ?? '' );
	} else if ( condition.operator === 'between' && Array.isArray( value ) ) {
		value = sprintf(
			/* translators: 1: lower bound, 2: upper bound. */
			__( '%1$s and %2$s', 'wpactpro-shipping-rate-builder' ),
			value[ 0 ],
			value[ 1 ]
		);
	} else if ( kind === 'money' ) {
		value = money( value, meta );
	} else if ( kind === 'weight' ) {
		value = `${ value } ${ meta?.weight_unit || 'kg' }`;
	}
	return `${ label } ${ op } ${ value }`;
}

function baseCostText( cost, meta ) {
	const amount = money( cost?.amount, meta );
	switch ( cost?.type ) {
		case 'per_item':
			return sprintf(
				/* translators: %s: amount. */
				__( '%s per item', 'wpactpro-shipping-rate-builder' ),
				amount
			);
		case 'per_weight':
			return sprintf(
				/* translators: 1: amount, 2: weight unit. */
				__( '%1$s per %2$s', 'wpactpro-shipping-rate-builder' ),
				amount,
				meta?.weight_unit || 'kg'
			);
		case 'percentage':
			return sprintf(
				/* translators: %s: percentage number. */
				__( '%s%% of the cart subtotal', 'wpactpro-shipping-rate-builder' ),
				Number( cost?.amount || 0 )
			);
		default:
			return sprintf(
				/* translators: %s: amount. */
				__( '%s flat', 'wpactpro-shipping-rate-builder' ),
				amount
			);
	}
}

function tierMetrics( tiers ) {
	const metrics = [
		...new Set(
			tiers.map( ( t ) => ( METRIC_LABEL[ t.metric ] ? METRIC_LABEL[ t.metric ]() : t.metric ) )
		),
	];
	return metrics.join( ' / ' );
}

function tierRange( tiers, meta ) {
	const amounts = tiers.map( ( t ) => Number( t.amount || 0 ) );
	const lo = Math.min( ...amounts );
	const hi = Math.max( ...amounts );
	return lo === hi ? money( lo, meta ) : `${ money( lo, meta ) }–${ money( hi, meta ) }`;
}

// Combines the base cost and any tiered extras into one readable clause.
function chargeText( cost, meta ) {
	const tiers = cost?.tiers || [];
	const baseAmount = Number( cost?.amount || 0 );
	const isFlatZero = ( ! cost?.type || cost.type === 'flat' ) && baseAmount === 0;

	if ( tiers.length && isFlatZero ) {
		// Tiers do all the work (e.g. weight-tiered rates).
		return sprintf(
			/* translators: 1: amount range, 2: metric list (e.g. "cart weight"). */
			__( '%1$s depending on %2$s', 'wpactpro-shipping-rate-builder' ),
			tierRange( tiers, meta ),
			tierMetrics( tiers )
		);
	}
	if ( tiers.length ) {
		return sprintf(
			/* translators: 1: base cost, 2: amount range, 3: metric list. */
			__( '%1$s, plus %2$s depending on %3$s', 'wpactpro-shipping-rate-builder' ),
			baseCostText( cost, meta ),
			tierRange( tiers, meta ),
			tierMetrics( tiers )
		);
	}
	if ( isFlatZero ) {
		return __( 'nothing (free shipping)', 'wpactpro-shipping-rate-builder' );
	}
	return baseCostText( cost, meta );
}

function zoneText( doc, meta ) {
	if ( doc.zone_scope !== 'selected' ) {
		return '';
	}
	const names = ( doc.zones || [] )
		.map( ( id ) => meta?.zones?.find( ( z ) => z.id === id )?.name )
		.filter( Boolean );
	if ( ! names.length ) {
		return '';
	}
	return (
		' — ' +
		sprintf(
			/* translators: %s: comma-separated zone names. */
			__( 'in %s', 'wpactpro-shipping-rate-builder' ),
			names.join( ', ' )
		)
	);
}

export function ruleSentence( doc, meta ) {
	const charge = chargeText( doc.cost, meta );
	const groupTexts = effectiveGroups( groupsFrom( doc ) ).map( ( group ) =>
		( group.conditions || [] )
			.map( ( c ) => conditionText( c, meta ) )
			.join( __( ' and ', 'wpactpro-shipping-rate-builder' ) )
	);

	const conditions = groupTexts.join(
		__( ', or when ', 'wpactpro-shipping-rate-builder' )
	);
	const main = conditions
		? sprintf(
			/* translators: 1: what is charged, 2: the conditions. */
			__( 'Charges %1$s when %2$s', 'wpactpro-shipping-rate-builder' ),
			charge,
			conditions
		)
		: sprintf(
			/* translators: %s: what is charged. */
			__( 'Charges %s on every order', 'wpactpro-shipping-rate-builder' ),
			charge
		);
	const freeOver =
		doc.cost?.free_over != null && doc.cost?.free_over !== ''
			? ' · ' +
				sprintf(
					/* translators: %s: amount. */
					__( 'free from %s', 'wpactpro-shipping-rate-builder' ),
					money( doc.cost.free_over, meta )
				)
			: '';
	return `${ main }${ zoneText( doc, meta ) }${ freeOver }`;
}

export function rateSummary( doc, meta ) {
	if ( ! doc?.cost ) {
		return '—';
	}
	const tiers = doc.cost.tiers || [];
	// A tier-driven rule with a $0 base is priced entirely by the tiers.
	if ( tiers.length && ( ! doc.cost.type || doc.cost.type === 'flat' ) && Number( doc.cost.amount || 0 ) === 0 ) {
		return tierRange( tiers, meta );
	}
	if ( Number( doc.cost.amount || 0 ) === 0 && doc.cost.type === 'flat' && ! tiers.length ) {
		return money( 0, meta );
	}
	const base = ( () => {
		switch ( doc.cost.type ) {
			case 'per_item':
				return sprintf(
					/* translators: %s: amount. */
					__( '%s/item', 'wpactpro-shipping-rate-builder' ),
					money( doc.cost.amount, meta )
				);
			case 'per_weight':
				return `${ money( doc.cost.amount, meta ) }/${ meta?.weight_unit || 'kg' }`;
			case 'percentage':
				return `${ Number( doc.cost.amount || 0 ) }%`;
			default:
				return money( doc.cost.amount, meta );
		}
	} )();
	return tiers.length ? `${ base }+` : base;
}
