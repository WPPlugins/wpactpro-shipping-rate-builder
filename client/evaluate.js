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

const SET_FIELDS = {
	contains_category: { field: 'category_ids', cast: Number },
	contains_product: { field: 'product_ids', cast: Number },
	contains_shipping_class: { field: 'shipping_classes', cast: String },
};

/**
 * @return {boolean|null} true/false when checkable, null when this condition
 *                        can't be evaluated client-side.
 */
function evalCondition( condition, cart ) {
	const field = NUMERIC_FIELDS[ condition.type ];
	if ( field ) {
		const actual = parseFloat( cart[ field ] ) || 0;
		if ( condition.operator === 'between' ) {
			const range = Array.isArray( condition.value ) ? condition.value : [];
			const lo = parseFloat( range[ 0 ] );
			const hi = parseFloat( range[ 1 ] );
			if ( isNaN( lo ) || isNaN( hi ) ) {
				return null;
			}
			return actual >= lo && actual <= hi;
		}
		const expected = parseFloat( condition.value );
		if ( isNaN( expected ) ) {
			return null;
		}
		switch ( condition.operator ) {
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
	const set = SET_FIELDS[ condition.type ];
	if ( set ) {
		const selected = ( Array.isArray( condition.value ) ? condition.value : [] ).map( set.cast );
		if ( ! selected.length ) {
			return null;
		}
		const inCart = ( cart[ set.field ] || [] ).map( set.cast );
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
