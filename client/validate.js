import { __ } from '@wordpress/i18n';
import { groupsFrom } from './conditionGroups';

/**
 * Client-side copy of RuleDocumentSanitizer's checks, so the builder can mark
 * a field as wrong before anything is sent. The server still validates every
 * save; this only stops a merchant waiting on a round trip to learn that a
 * cart can't weigh -5 kg.
 *
 * Errors are keyed exactly as the server keys them, so one set of field
 * bindings shows either.
 */

const NUMERIC_KINDS = [ 'money', 'weight', 'volume', 'dimension', 'integer', 'number' ];
const LIST_KINDS = [ 'product', 'category', 'tag', 'shipping_class', 'multiselect', 'lookup' ];

const isBlank = ( value ) => value === '' || value === null || value === undefined;

const isNumber = ( value ) =>
	! isBlank( value ) && ! Array.isArray( value ) && Number.isFinite( Number( value ) );

function amountError( value, kind ) {
	if ( ! isNumber( value ) ) {
		return __( 'Enter a number.', 'wpactpro-shipping-rate-builder' );
	}
	const number = Number( value );
	if ( number < 0 ) {
		return __( 'Enter a number of 0 or more.', 'wpactpro-shipping-rate-builder' );
	}
	if ( kind === 'integer' && ! Number.isInteger( number ) ) {
		return __( 'Enter a whole number.', 'wpactpro-shipping-rate-builder' );
	}
	return '';
}

function numberError( value, operator, kind ) {
	if ( operator !== 'between' ) {
		return amountError( value, kind );
	}
	const pair = Array.isArray( value ) ? value : [];
	if ( pair.length < 2 || ! isNumber( pair[ 0 ] ) || ! isNumber( pair[ 1 ] ) ) {
		return __( 'Enter both a minimum and a maximum.', 'wpactpro-shipping-rate-builder' );
	}
	const error = amountError( pair[ 0 ], kind ) || amountError( pair[ 1 ], kind );
	if ( error ) {
		return error;
	}
	if ( Number( pair[ 0 ] ) > Number( pair[ 1 ] ) ) {
		return __( 'The minimum must not be more than the maximum.', 'wpactpro-shipping-rate-builder' );
	}
	return '';
}

function momentError( value, kind ) {
	const text = String( value ?? '' ).trim();
	if ( kind === 'date' ) {
		// Round-trip through Date: Date.parse alone accepts 2026-02-30 and rolls
		// it into March, where the server's strict check refuses it.
		const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec( text );
		const date = match && new Date( Date.UTC( +match[ 1 ], +match[ 2 ] - 1, +match[ 3 ] ) );
		const valid =
			!! date &&
			date.getUTCFullYear() === +match[ 1 ] &&
			date.getUTCMonth() === +match[ 2 ] - 1 &&
			date.getUTCDate() === +match[ 3 ];
		return valid ? '' : __( 'Enter a date.', 'wpactpro-shipping-rate-builder' );
	}
	return /^([01]?\d|2[0-3]):[0-5]\d$/.test( text )
		? ''
		: __( 'Enter a time.', 'wpactpro-shipping-rate-builder' );
}

/** The error for one condition's value, or '' when it is fine. */
export function conditionValueError( condition, schema ) {
	const kind = schema?.value?.kind || 'number';
	const { operator, value } = condition;

	if ( NUMERIC_KINDS.includes( kind ) ) {
		return numberError( value, operator, kind );
	}
	if ( LIST_KINDS.includes( kind ) ) {
		const list = ( Array.isArray( value ) ? value : [] ).filter(
			( v ) => ! isBlank( v ) && String( v ) !== '0'
		);
		return list.length
			? ''
			: __( 'Choose at least one option.', 'wpactpro-shipping-rate-builder' );
	}
	if ( kind === 'text' || kind === 'select' ) {
		return String( Array.isArray( value ) ? '' : value ?? '' ).trim()
			? ''
			: __( 'Enter a value.', 'wpactpro-shipping-rate-builder' );
	}
	if ( kind === 'category_money' ) {
		const current = value && typeof value === 'object' && ! Array.isArray( value ) ? value : {};
		if ( ! ( current.categories || [] ).length ) {
			return __( 'Choose at least one category.', 'wpactpro-shipping-rate-builder' );
		}
		return numberError( current.amount, operator, 'money' );
	}
	if ( kind === 'date' || kind === 'time' ) {
		if ( operator !== 'between' ) {
			return momentError( value, kind );
		}
		const pair = Array.isArray( value ) ? value : [];
		if ( pair.length < 2 || isBlank( pair[ 0 ] ) || isBlank( pair[ 1 ] ) ) {
			return __( 'Enter both a minimum and a maximum.', 'wpactpro-shipping-rate-builder' );
		}
		const error = momentError( pair[ 0 ], kind ) || momentError( pair[ 1 ], kind );
		if ( error ) {
			return error;
		}
		// A time window may cross midnight (22:00–06:00); a date range may not.
		if ( kind === 'date' && pair[ 0 ] > pair[ 1 ] ) {
			return __( 'The start date must be on or before the end date.', 'wpactpro-shipping-rate-builder' );
		}
	}
	return '';
}

/** The error for one tier row, or ''. */
export function tierError( tier ) {
	const values = [ tier.min, tier.amount ];
	if ( ! isBlank( tier.max ) ) {
		values.push( tier.max );
	}
	if ( values.some( ( v ) => ! isBlank( v ) && ! isNumber( v ) ) ) {
		return __( 'Enter a number.', 'wpactpro-shipping-rate-builder' );
	}
	if ( values.some( ( v ) => Number( v ) < 0 ) ) {
		return __( 'Tier values can’t be negative.', 'wpactpro-shipping-rate-builder' );
	}
	if ( ! isBlank( tier.max ) && Number( tier.max ) < Number( tier.min || 0 ) ) {
		return __( 'A tier’s “to” value must not be less than its “from” value.', 'wpactpro-shipping-rate-builder' );
	}
	return '';
}

/**
 * Every problem in a rule document, keyed by field path. Empty means the
 * rule can be saved.
 *
 * @param {Object} doc  Rule document being edited.
 * @param {Object} meta Boot payload; supplies the condition schemas.
 * @return {Object<string,string>} Path → message.
 */
export function validateRule( doc, meta ) {
	const errors = {};
	if ( ! doc ) {
		return errors;
	}

	if ( ! String( doc.title || '' ).trim() ) {
		errors.title = __( 'Give the rule a name.', 'wpactpro-shipping-rate-builder' );
	}

	groupsFrom( doc ).forEach( ( group, g ) => {
		( group.conditions || [] ).forEach( ( condition, i ) => {
			const schema = meta?.schemas?.[ condition.type ];
			if ( ! schema ) {
				return; // The server reports an unknown type; nothing to check here.
			}
			const message = conditionValueError( condition, schema );
			if ( message ) {
				errors[ `condition_groups.${ g }.conditions.${ i }.value` ] = message;
			}
		} );
	} );

	const cost = doc.cost || {};
	if ( ! isNumber( cost.amount ) ) {
		errors[ 'cost.amount' ] = __( 'Enter an amount.', 'wpactpro-shipping-rate-builder' );
	} else if ( Number( cost.amount ) < 0 ) {
		errors[ 'cost.amount' ] = __( 'The amount can’t be negative.', 'wpactpro-shipping-rate-builder' );
	}

	if ( ! isBlank( cost.per_item_extra ) && ( ! isNumber( cost.per_item_extra ) || Number( cost.per_item_extra ) < 0 ) ) {
		errors[ 'cost.per_item_extra' ] = __( 'The per-item amount can’t be negative.', 'wpactpro-shipping-rate-builder' );
	}

	if ( ! isBlank( cost.free_over ) && ( ! isNumber( cost.free_over ) || Number( cost.free_over ) < 0 ) ) {
		errors[ 'cost.free_over' ] = __( 'The free shipping amount can’t be negative.', 'wpactpro-shipping-rate-builder' );
	}

	( cost.tiers || [] ).forEach( ( tier, i ) => {
		const message = tierError( tier );
		if ( message ) {
			errors[ `cost.tiers.${ i }` ] = message;
		}
	} );

	return errors;
}
