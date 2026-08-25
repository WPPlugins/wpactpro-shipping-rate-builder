import { useState, useEffect, useRef } from '@wordpress/element';
import { lookup, resolveLookup } from '../api';
import TokenSelect from './TokenSelect';

/**
 * Multi-select with lazy, paginated search — same UX as the WPActpro
 * Estimated Delivery Date plugin's picker: chips control, debounced search,
 * 20 results per page with "Load more", labels resolved for saved values.
 *
 * This owns only the data: the REST lookup, pagination and label resolution.
 * `TokenSelect` draws it, so this picker and the schema-driven `multiselect`
 * kind are visually identical — a rule row can hold one of each.
 */
export default function AsyncMultiSelect( { kind, values = [], onChange, placeholder } ) {
	const [ opened, setOpened ] = useState( false );
	const [ q, setQ ] = useState( '' );
	const [ results, setResults ] = useState( [] );
	const [ more, setMore ] = useState( false );
	const [ page, setPage ] = useState( 1 );
	const [ loading, setLoading ] = useState( false );
	const [ labels, setLabels ] = useState( {} );
	const [ resolving, setResolving ] = useState( false );
	const timer = useRef();

	const mergeLabels = ( items ) =>
		setLabels( ( prev ) => {
			const merged = { ...prev };
			( items || [] ).forEach( ( o ) => {
				merged[ String( o.value ) ] = o.label;
			} );
			return merged;
		} );

	// Resolve labels for saved/selected values so chips show names, not ids.
	useEffect( () => {
		const unknown = values.filter( ( v ) => ! ( String( v ) in labels ) );
		if ( ! unknown.length ) {
			return;
		}

		// Held for the whole round trip so TokenSelect can show a placeholder
		// instead of the raw id. Anything the server does not return is
		// recorded as null — resolved, but missing — otherwise the value stays
		// unknown and is re-requested on every render.
		setResolving( true );
		resolveLookup( kind, unknown )
			.then( ( r ) => {
				const returned = new Set(
					( r.results || [] ).map( ( o ) => String( o.value ) )
				);
				setLabels( ( prev ) => {
					const merged = { ...prev };
					( r.results || [] ).forEach( ( o ) => {
						merged[ String( o.value ) ] = o.label;
					} );
					unknown.forEach( ( v ) => {
						if ( ! returned.has( String( v ) ) ) {
							merged[ String( v ) ] = null;
						}
					} );
					return merged;
				} );
			} )
			.catch( () => {} )
			.finally( () => setResolving( false ) );
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ values.join( ',' ), kind ] );

	// Debounced, paginated search — deferred until the picker is first
	// opened, so a page of lookup conditions issues no requests on load.
	useEffect( () => {
		if ( ! opened ) {
			return undefined;
		}
		clearTimeout( timer.current );
		timer.current = setTimeout( () => {
			setLoading( true );
			setPage( 1 );
			lookup( kind, q, 1 )
				.then( ( r ) => {
					setResults( r.results || [] );
					setMore( !! r.more );
					mergeLabels( r.results );
					setLoading( false );
				} )
				.catch( () => setLoading( false ) );
		}, 300 );
		return () => clearTimeout( timer.current );
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ q, kind, opened ] );

	const loadMore = () => {
		const next = page + 1;
		setLoading( true );
		lookup( kind, q, next )
			.then( ( r ) => {
				setResults( ( prev ) => [ ...prev, ...( r.results || [] ) ] );
				setMore( !! r.more );
				setPage( next );
				mergeLabels( r.results );
				setLoading( false );
			} )
			.catch( () => setLoading( false ) );
	};

	return (
		<TokenSelect
			values={ values }
			onChange={ onChange }
			options={ results }
			labels={ labels }
			search={ q }
			onSearchChange={ setQ }
			onOpen={ () => setOpened( true ) }
			loading={ loading }
			more={ more }
			onLoadMore={ loadMore }
			placeholder={ placeholder }
			resolving={ resolving }
		/>
	);
}
