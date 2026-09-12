import { useState, useEffect, useRef } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

/**
 * Chips-and-dropdown control shared by every multi-value condition kind.
 *
 * Presentation only — it never fetches. Two callers, two modes:
 *
 * - **Static** (the schema-driven `multiselect` kind): hand it `options` and
 *   nothing else. It owns the search box and filters those options locally.
 *   Role and weekday lists are small and already in the payload, so there is
 *   nothing to fetch.
 * - **Controlled** (`AsyncMultiSelect`): pass `search` and `onSearchChange`
 *   and it stops filtering, leaving the parent to decide what `options`
 *   contains. `more`/`onLoadMore`/`loading` drive the paginated REST case.
 *
 * Passing `onSearchChange` is what switches modes. Everything else is shared,
 * so both pickers look identical in the builder — which matters, because a
 * rule row can hold one of each.
 */
export default function TokenSelect( {
	values = [],
	onChange,
	options = [],
	labels = {},
	search,
	onSearchChange,
	onOpen,
	loading = false,
	more = false,
	onLoadMore,
	placeholder,
	resolving = false,
} ) {
	const controlled = typeof onSearchChange === 'function';
	const [ open, setOpen ] = useState( false );
	const [ localQuery, setLocalQuery ] = useState( '' );
	const boxRef = useRef();

	// The async wrapper defers its first REST call until this fires, so a page
	// full of lookup conditions costs nothing until one is actually opened.
	const reveal = () => {
		setOpen( true );
		if ( typeof onOpen === 'function' ) {
			onOpen();
		}
	};

	const query = controlled ? search ?? '' : localQuery;

	// Close on outside click, matching the rest of the builder's popovers.
	useEffect( () => {
		const handler = ( event ) => {
			if ( boxRef.current && ! boxRef.current.contains( event.target ) ) {
				setOpen( false );
			}
		};
		document.addEventListener( 'mousedown', handler );
		return () => document.removeEventListener( 'mousedown', handler );
	}, [] );

	// Values arrive as strings from the server and as numbers locally, so every
	// identity comparison goes through String() — including the labels map,
	// which is keyed the same way.
	const isSelected = ( v ) => values.some( ( x ) => String( x ) === String( v ) );

	const unselected = options.filter( ( o ) => ! isSelected( o.value ) );
	const available = controlled
		? unselected
		: unselected.filter( ( o ) =>
			String( o.label ).toLowerCase().includes( query.trim().toLowerCase() )
		);

	/*
	 * A chip shows a name, a placeholder, or an explicit marker — never a bare
	 * id dressed as a name. Returning String( v ) while the label request was
	 * still in flight is what made saved chips render their ids and then flip
	 * to names a moment later; returning it after a failed resolve left a
	 * number that reads like a product called "180749".
	 *
	 * A null entry means resolved-and-missing, which is why it is checked for
	 * truthiness before `in`: the key exists, the label does not.
	 */
	const labelFor = ( v ) => {
		const key = String( v );
		const fromOptions = options.find( ( o ) => String( o.value ) === key );

		if ( fromOptions ) {
			return fromOptions.label;
		}
		if ( labels[ key ] ) {
			return labels[ key ];
		}
		if ( ! ( key in labels ) && resolving ) {
			return null;
		}

		return sprintf(
			/* translators: %s: numeric id of an item that no longer exists. */
			__( '#%s (unavailable)', 'wpactpro-shipping-rate-builder' ),
			key
		);
	};

	const add = ( v ) => {
		if ( ! isSelected( v ) ) {
			onChange( [ ...values, v ] );
		}
	};
	const remove = ( v ) => onChange( values.filter( ( x ) => String( x ) !== String( v ) ) );

	const setQuery = ( next ) => ( controlled ? onSearchChange( next ) : setLocalQuery( next ) );

	return (
		<div className="wpsr-ams" ref={ boxRef }>
			<div
				className="wpsr-ams__control"
				onClick={ reveal }
				onKeyDown={ ( e ) => {
					if ( e.key === 'Enter' || e.key === ' ' ) {
						reveal();
					}
				} }
				role="button"
				tabIndex={ 0 }
				aria-label={ __( 'Select options', 'wpactpro-shipping-rate-builder' ) }
			>
				{ values.length === 0 && (
					<span className="wpsr-ams__ph">
						{ placeholder || __( 'Any', 'wpactpro-shipping-rate-builder' ) }
					</span>
				) }
				{ values.map( ( v ) => (
					<span
						className={
							'wpsr-ams__chip' +
							( null === labelFor( v ) ? ' wpsr-ams__chip--loading' : '' )
						}
						key={ String( v ) }
					>
						{ labelFor( v ) }
						<button
							type="button"
							onClick={ ( e ) => {
								e.stopPropagation();
								remove( v );
							} }
							aria-label={ __( 'Remove', 'wpactpro-shipping-rate-builder' ) }
						>
							✕
						</button>
					</span>
				) ) }
			</div>
			{ open && (
				<div className="wpsr-ams__menu">
					<input
						className="wpsr-ams__search"
						// eslint-disable-next-line jsx-a11y/no-autofocus
						autoFocus
						placeholder={ __( 'Search…', 'wpactpro-shipping-rate-builder' ) }
						value={ query }
						onChange={ ( e ) => setQuery( e.target.value ) }
					/>
					<div className="wpsr-ams__list">
						{ available.map( ( o ) => (
							<button
								type="button"
								className="wpsr-ams__opt"
								key={ String( o.value ) }
								onClick={ () => add( o.value ) }
							>
								{ o.label }
							</button>
						) ) }
						{ loading && (
							<div className="wpsr-ams__hint">
								{ __( 'Loading…', 'wpactpro-shipping-rate-builder' ) }
							</div>
						) }
						{ ! loading && available.length === 0 && (
							<div className="wpsr-ams__hint">
								{ __( 'No matches', 'wpactpro-shipping-rate-builder' ) }
							</div>
						) }
						{ more && ! loading && (
							<button type="button" className="wpsr-ams__more" onClick={ onLoadMore }>
								{ __( 'Load more', 'wpactpro-shipping-rate-builder' ) }
							</button>
						) }
					</div>
				</div>
			) }
		</div>
	);
}
