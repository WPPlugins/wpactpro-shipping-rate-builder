import { __, sprintf } from '@wordpress/i18n';
import { FormTokenField } from '@wordpress/components';

/**
 * Multi-value picker shared by every multi-value condition kind, drawn with
 * WordPress's own FormTokenField — the control the block editor uses for tags.
 *
 * Presentation only — it never fetches. Two callers, two modes:
 *
 * - **Static** (the schema-driven `multiselect` kind): hand it `options` and
 *   nothing else. FormTokenField filters them as the merchant types.
 * - **Controlled** (`AsyncMultiSelect`): pass `onSearchChange` and the parent
 *   decides what `options` holds, refetching as the search changes.
 *
 * Values are ids, but FormTokenField works in display text: it matches typed
 * text against its suggestions as strings. So every id gets one display
 * string, unique within the control — two products called "T-shirt" become
 * "T-shirt (#12)" and "T-shirt (#40)" — and changes are mapped back to ids.
 * Only text that maps to a known id can become a token; typing a name that is
 * not in the list adds nothing.
 */
export default function TokenSelect( {
	values = [],
	onChange,
	options = [],
	labels = {},
	onSearchChange,
	onOpen,
	placeholder,
	resolving = false,
	label,
	hideLabel = false,
} ) {
	// Values arrive as strings from the server and as numbers locally, so every
	// identity comparison goes through String().
	const nameFor = ( key ) => {
		const fromOptions = options.find( ( o ) => String( o.value ) === key );
		if ( fromOptions ) {
			return fromOptions.label;
		}
		if ( labels[ key ] ) {
			return labels[ key ];
		}
		// A null entry means resolved-and-missing; no entry means not resolved yet.
		if ( ! ( key in labels ) && resolving ) {
			return null;
		}
		return sprintf(
			/* translators: %s: numeric id of an item that no longer exists. */
			__( '#%s (unavailable)', 'wpactpro-shipping-rate-builder' ),
			key
		);
	};

	const ids = [];
	const original = {};
	[ ...values, ...options.map( ( o ) => o.value ) ].forEach( ( v ) => {
		const key = String( v );
		if ( ! ( key in original ) ) {
			original[ key ] = v;
			ids.push( key );
		}
	} );

	const names = Object.fromEntries( ids.map( ( key ) => [ key, nameFor( key ) ] ) );
	const counts = {};
	Object.values( names ).forEach( ( name ) => {
		counts[ name ] = ( counts[ name ] || 0 ) + 1;
	} );

	const textFor = ( key ) => {
		const name = names[ key ];
		if ( name === null ) {
			// Still resolving. The token needs a unique value, but displayTransform
			// below shows "Loading…" in its place: an id dressed as a name would
			// flip to the real name a moment later.
			return `#${ key }`;
		}
		return counts[ name ] > 1 ? `${ name } (#${ key })` : name;
	};
	const pending = new Set( ids.filter( ( key ) => names[ key ] === null ).map( textFor ) );
	const display = ( text ) =>
		pending.has( text ) ? __( 'Loading…', 'wpactpro-shipping-rate-builder' ) : text;

	const keyForText = Object.fromEntries( ids.map( ( key ) => [ textFor( key ), key ] ) );
	const selected = new Set( values.map( String ) );

	const tokens = values.map( ( v ) => {
		const key = String( v );
		return names[ key ] === null ? { value: textFor( key ), status: 'validating' } : textFor( key );
	} );

	const suggestions = options
		.map( ( o ) => String( o.value ) )
		.filter( ( key ) => ! selected.has( key ) )
		.map( textFor );

	const handleChange = ( next ) => {
		const keys = next
			.map( ( token ) => keyForText[ typeof token === 'string' ? token : token.value ] )
			.filter( ( key ) => key !== undefined );
		onChange( [ ...new Set( keys ) ].map( ( key ) => original[ key ] ) );
	};

	return (
		<div className={ hideLabel ? 'wpsr-tokens wpsr-tokens--label-hidden' : 'wpsr-tokens' }>
			<FormTokenField
				__next40pxDefaultSize
				__nextHasNoMarginBottom
				__experimentalExpandOnFocus
				// No "Separate with commas" tip: these tokens are picked, not typed.
				// WordPress 7.1 hides it with an empty help; older versions show
				// it, and style.scss hides it there.
				help=""
				__experimentalValidateInput={ ( text ) => text in keyForText }
				label={ label || __( 'Select options', 'wpactpro-shipping-rate-builder' ) }
				value={ tokens }
				displayTransform={ display }
				suggestions={ suggestions }
				onChange={ handleChange }
				onInputChange={ onSearchChange }
				onFocus={ onOpen }
				placeholder={ values.length ? '' : placeholder || __( 'Any', 'wpactpro-shipping-rate-builder' ) }
				maxSuggestions={ 50 }
			/>
		</div>
	);
}
