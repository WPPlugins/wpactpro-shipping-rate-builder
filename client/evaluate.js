/**
 * Client-side draft evaluation for the live checkout preview. Mirrors the
 * server engine for every condition type the simulator cart can express;
 * anything unknown (e.g. add-on condition types) is reported as "not
 * previewed" rather than guessed.
 */

import { rateSummary } from './sentence';
import { groupsFrom, flattenGroups, effectiveGroups } from './conditionGroups';

const NUMERIC_FIELDS = {
	cart_subtotal: 'subtotal',
	cart_weight: 'weight',
	item_quantity: 'items',
};

/**
 * Categories the test cart holds: those picked, plus any given a subtotal —
 * the same union SimulateController builds, so preview and Simulator agree.
 */
function cartCategories( cart ) {
	const fromAmounts = Object.entries( cart.category_subtotals || {} )
		.filter( ( [ , amount ] ) => ( parseFloat( amount ) || 0 ) > 0 )
		.map( ( [ id ] ) => Number( id ) );
	return [ ...( cart.category_ids || [] ).map( Number ), ...fromAmounts ];
}

/**
 * Products the test cart holds: those picked, plus chosen variations — a
 * variation is a product in the cart, as SimulateController counts it.
 */
function cartProducts( cart ) {
	return [ ...( cart.product_ids || [] ), ...( cart.variation_ids || [] ) ];
}

const SET_FIELDS = {
	contains_category: { field: 'category_ids', cast: Number, read: cartCategories },
	contains_product: { field: 'product_ids', cast: Number, read: cartProducts },
	contains_variation: { field: 'variation_ids', cast: Number, read: cartProducts },
	contains_attribute: { field: 'attribute_term_ids', cast: Number },
	contains_tag: { field: 'tag_ids', cast: Number },
	contains_shipping_class: { field: 'shipping_classes', cast: String },
};

/**
 * Mirrors Operators::numeric(). null when the configured value is incomplete.
 *
 * @return {boolean|null}
 */
function compareNumber( actual, operator, value ) {
	if ( operator === 'between' ) {
		const range = Array.isArray( value ) ? value : [];
		const lo = parseFloat( range[ 0 ] );
		const hi = parseFloat( range[ 1 ] );
		if ( isNaN( lo ) || isNaN( hi ) ) {
			return null;
		}
		return actual >= lo && actual <= hi;
	}
	const expected = parseFloat( value );
	if ( isNaN( expected ) ) {
		return null;
	}
	switch ( operator ) {
		case 'over':
			return actual > expected;
		case 'under':
			return actual < expected;
		case 'at_least':
			return actual >= expected;
		case 'at_most':
			return actual <= expected;
		default:
			return null;
	}
}

/**
 * @return {boolean|null} true/false when checkable, null when this condition
 *                        can't be evaluated client-side.
 */
function evalCondition( condition, cart ) {
	const field = NUMERIC_FIELDS[ condition.type ];
	if ( field ) {
		return compareNumber( parseFloat( cart[ field ] ) || 0, condition.operator, condition.value );
	}
	if ( condition.type === 'category_subtotal' ) {
		// The test cart states one subtotal per category, so summing the
		// chosen ones is what CartContext::subtotal_in_categories() does with
		// the one-line-per-category cart the Simulator builds from it.
		const value = condition.value || {};
		const chosen = ( Array.isArray( value.categories ) ? value.categories : [] ).map( String );
		if ( ! chosen.length ) {
			return null;
		}
		const amounts = cart.category_subtotals || {};
		const actual = chosen.reduce( ( sum, id ) => sum + ( parseFloat( amounts[ id ] ) || 0 ), 0 );
		return compareNumber( actual, condition.operator, value.amount );
	}
	const set = SET_FIELDS[ condition.type ];
	if ( set ) {
		const selected = ( Array.isArray( condition.value ) ? condition.value : [] ).map( set.cast );
		if ( ! selected.length ) {
			return null;
		}
		const inCart = ( set.read ? set.read( cart ) : cart[ set.field ] || [] ).map( set.cast );
		const overlap = selected.some( ( value ) => inCart.includes( value ) );
		return condition.operator === 'not_in' ? ! overlap : overlap;
	}
	return null;
}

/**
 * Evaluate a draft rule document against the simulator test cart.
 *
 * @return {Object} { state: 'inactive'|'match'|'fail', failed, checked,
 *                    unchecked, total, free, rateLabel }
 */
export function evaluateDraft( doc, cart, meta ) {
	if ( ! doc ) {
		return null;
	}
	if ( doc.status === 'inactive' ) {
		return { state: 'inactive' };
	}
	const groups = effectiveGroups( groupsFrom( doc ) );
	const all = flattenGroups( groups );
	let unchecked = 0;
	let failed = null;
	let anyGroupCouldMatch = false;

	for ( const group of groups ) {
		let groupFailed = null;

		for ( const condition of group.conditions || [] ) {
			const result = evalCondition( condition, cart );
			if ( result === null ) {
				unchecked++;
				continue;
			}
			if ( ! result ) {
				groupFailed = condition;
				break;
			}
		}

		if ( groupFailed === null ) {
			// Either every condition passed, or the only doubt is an
			// unjudgeable one — in both cases this group may match, so the
			// rule must not be reported as failing.
			anyGroupCouldMatch = true;
		} else if ( failed === null ) {
			// Remember the first concrete failure to show the merchant.
			failed = groupFailed;
		}
	}

	if ( anyGroupCouldMatch ) {
		failed = null;
	}

	const freeOver = doc.cost?.free_over;
	const free =
		! failed &&
		freeOver != null &&
		freeOver !== '' &&
		( parseFloat( cart.subtotal ) || 0 ) >= parseFloat( freeOver );
	return {
		state: failed ? 'fail' : 'match',
		failed,
		checked: all.length - unchecked,
		unchecked,
		total: all.length,
		free,
		rateLabel: free ? null : rateSummary( doc, meta ),
	};
}
