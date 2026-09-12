import { useEffect, useMemo, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import { CircleCheck, CircleOff, CircleX, Flag, FlaskConical } from 'lucide-react';
import ValuePicker from '../components/ValuePicker';
import { rateSummary } from '../sentence';
import { groupsFrom, flattenGroups } from '../conditionGroups';
import * as api from '../api';

const SKIP_TEXT = {
	inactive: () => __( 'Rule is disabled', 'wpactpro-shipping-rate-builder' ),
	zone: () => __( 'Not targeted at this zone', 'wpactpro-shipping-rate-builder' ),
	invalid: () => __( 'Invalid configuration — edit the rule to fix it', 'wpactpro-shipping-rate-builder' ),
	error: () => __( 'Rule errored and was skipped', 'wpactpro-shipping-rate-builder' ),
};

function traceStatus( row, meta ) {
	if ( row.matched ) {
		return {
			icon: CircleCheck,
			tone: 'match',
			label: __( 'Matched', 'wpactpro-shipping-rate-builder' ),
			detail: __( 'All conditions passed', 'wpactpro-shipping-rate-builder' ),
		};
	}
	if ( row.skip_reason === 'condition_failed' ) {
		const schema = meta?.schemas?.[ row.failed_condition?.type ];
		return {
			icon: CircleX,
			tone: 'miss',
			label: __( 'No match', 'wpactpro-shipping-rate-builder' ),
			detail: sprintf(
				/* translators: %s: condition label. */
				__( 'Failed: %s', 'wpactpro-shipping-rate-builder' ),
				schema?.label || row.failed_condition?.type || ''
			),
		};
	}
	return {
		icon: CircleOff,
		tone: 'skip',
		label: __( 'Skipped', 'wpactpro-shipping-rate-builder' ),
		detail: ( SKIP_TEXT[ row.skip_reason ] || ( () => __( 'Skipped', 'wpactpro-shipping-rate-builder' ) ) )(),
	};
}

/**
 * Which test-cart inputs matter, derived from the rules themselves (plus the
 * draft being edited): a field is shown only when some rule's conditions,
 * cost type, or tiers actually read it. Subtotal and zone are always shown.
 *
 * Conditions are read through groupsFrom(), not doc.conditions. The sanitizer
 * stopped emitting a flat `conditions` key when condition groups landed, so
 * reading it directly found nothing on every stored rule — and a rule
 * conditioned on a product got no product picker, which made it impossible to
 * simulate a cart that satisfies it.
 */
function usedInputs( docs ) {
	const used = {
		weight: false,
		items: false,
		products: false,
		categories: false,
		classes: false,
		volume: false,
		maxDimension: false,
		postcode: false,
		city: false,
		customer: false,
	};
	for ( const doc of docs ) {
		for ( const condition of flattenGroups( groupsFrom( doc ) ) ) {
			if ( condition.type === 'cart_weight' ) {
				used.weight = true;
			} else if ( condition.type === 'item_quantity' ) {
				used.items = true;
			} else if ( condition.type === 'contains_product' ) {
				used.products = true;
			} else if ( condition.type === 'contains_category' ) {
				used.categories = true;
			} else if ( condition.type === 'contains_shipping_class' ) {
				used.classes = true;
			} else if ( condition.type === 'cart_volume' ) {
				used.volume = true;
			} else if ( condition.type === 'max_dimension' ) {
				used.maxDimension = true;
			} else if ( condition.type === 'postcode_matches' ) {
				used.postcode = true;
			} else if ( condition.type === 'city_matches' ) {
				used.city = true;
			} else if ( condition.type === 'specific_customer' ) {
				used.customer = true;
			} else if ( condition.type === 'dimensional_weight' ) {
				// Derived from volume, not a measurement of its own — it lights
				// up the volume input rather than adding a fourth field.
				used.volume = true;
			}
		}
		const cost = doc.cost || {};
		if ( cost.type === 'per_weight' ) {
			used.weight = true;
		}
		if ( cost.type === 'per_item' ) {
			used.items = true;
		}
		for ( const tier of cost.tiers || [] ) {
			if ( tier.metric === 'cart_weight' ) {
				used.weight = true;
			} else if ( tier.metric === 'item_quantity' ) {
				used.items = true;
			}
		}
	}
	return used;
}

// Survives unmounts so revisiting the tab paints the right fields immediately
// (a background refetch still keeps it fresh) instead of flashing all fields.
let rulesCache = null;

export default function Simulator( { meta, cart, setCart, zoneId, setZoneId, draft } ) {
	const [ rows, setRows ] = useState( rulesCache );
	const [ result, setResult ] = useState( null );
	const [ running, setRunning ] = useState( false );
	const [ error, setError ] = useState( '' );
	const symbol = meta?.currency?.symbol || '$';

	// A cart created before this release carries no country, and an empty one
	// makes wc_get_wildcard_postcodes() skip the country's separator — the
	// Simulator would then disagree with checkout on its own example pattern.
	const baseCountry = meta?.base_country || '';
	useEffect( () => {
		if ( ! cart.country && baseCountry ) {
			setCart( ( c ) => ( { ...c, country: baseCountry } ) );
		}
	}, [ cart.country, baseCountry, setCart ] );

	useEffect( () => {
		api.getRules().then( ( fetched ) => {
			rulesCache = fetched;
			setRows( fetched );
		} );
	}, [] );

	const docs = useMemo( () => {
		const list = ( rows || [] ).map( ( row ) => row.document ).filter( Boolean );
		if ( draft ) {
			list.push( draft );
		}
		return list;
	}, [ rows, draft ] );

	const docById = useMemo(
		() => Object.fromEntries( ( rows || [] ).map( ( row ) => [ row.id, row.document ] ) ),
		[ rows ]
	);

	const loading = rows === null;
	const used = usedInputs( docs );
	const anyPicker = used.products || used.categories || used.classes;

	const run = async () => {
		setRunning( true );
		setError( '' );
		try {
			const response = await api.simulate( cart, zoneId );
			setResult( response );
		} catch ( err ) {
			setError( err?.message || __( 'The simulation couldn’t be run.', 'wpactpro-shipping-rate-builder' ) );
		} finally {
			setRunning( false );
		}
	};

	const outcomeText = ( outcome ) => {
		if ( ! outcome.rates.length ) {
			return __( 'No rule matched — this plugin offers no rates for this cart.', 'wpactpro-shipping-rate-builder' );
		}
		const rates = outcome.rates
			.map( ( rate ) => `${ rate.label } → ${ symbol }${ Number( rate.cost ).toFixed( 2 ) }` )
			.join( ' · ' );
		const mode =
			outcome.resolution_mode === 'priority_only'
				? __( '(highest-priority rule only)', 'wpactpro-shipping-rate-builder' )
				: __( '(all matching rates shown — customer picks)', 'wpactpro-shipping-rate-builder' );
		const hidden = outcome.hidden_others
			? ' · ' + __( 'other shipping methods hidden', 'wpactpro-shipping-rate-builder' )
			: '';
		return `${ rates } ${ mode }${ hidden }`;
	};

	// The rule's pricing formula, shown next to the computed amount whenever it
	// isn't a plain flat cost (per item / per weight / percent / tiers).
	const rateFormula = ( ruleId ) => {
		const doc = docById[ ruleId ];
		if ( ! doc?.cost ) {
			return '';
		}
		const structured =
			[ 'per_item', 'per_weight', 'percentage' ].includes( doc.cost.type ) ||
			( doc.cost.tiers || [] ).length > 0;
		return structured ? rateSummary( doc, meta ) : '';
	};

	return (
		<>
			<div className="wpsr-card">
				<div className="wpsr-card__title">{ __( 'Test cart', 'wpactpro-shipping-rate-builder' ) }</div>
				<div className="wpsr-card__desc" style={ { marginBottom: '18px' } }>
					{ __( 'Build a cart and see exactly how every rule evaluates — before your customers do.', 'wpactpro-shipping-rate-builder' ) }
					{ ! loading && (
						<>
							{ ' ' }
							{ __( 'Only the cart fields your rules actually use are shown.', 'wpactpro-shipping-rate-builder' ) }
						</>
					) }
				</div>
				{ loading && (
					<div aria-busy="true">
						<div className="wpsr-cartgrid">
							{ [ 90, 110, 80, 170 ].map( ( width, n ) => (
								<div key={ n } className="wpsr-fld">
									<span className="wpsr-skel" style={ { width: '72px', height: '12px' } } />
									<span className="wpsr-skel" style={ { width: `${ width }px`, height: '38px' } } />
								</div>
							) ) }
						</div>
						<span className="wpsr-skel" style={ { width: '150px', height: '38px', marginTop: '18px' } } />
					</div>
				) }
				{ ! loading && (
				<>
				<div className="wpsr-cartgrid">
					{ used.weight && (
						<label className="wpsr-fld">
							<span>{ `${ __( 'Weight', 'wpactpro-shipping-rate-builder' ) } (${ meta?.weight_unit || 'kg' })` }</span>
							<input
								type="number"
								className="wpsr-input wpsr-input--num"
								value={ cart.weight }
								onChange={ ( e ) => setCart( ( c ) => ( { ...c, weight: e.target.value } ) ) }
							/>
						</label>
					) }
					<label className="wpsr-fld">
						<span>{ `${ __( 'Subtotal', 'wpactpro-shipping-rate-builder' ) } (${ symbol })` }</span>
						<input
							type="number"
							className="wpsr-input wpsr-input--num"
							value={ cart.subtotal }
							onChange={ ( e ) => setCart( ( c ) => ( { ...c, subtotal: e.target.value } ) ) }
						/>
					</label>
					{ used.items && (
						<label className="wpsr-fld">
							<span>{ __( 'Item count', 'wpactpro-shipping-rate-builder' ) }</span>
							<input
								type="number"
								className="wpsr-input wpsr-input--num"
								value={ cart.items }
								onChange={ ( e ) => setCart( ( c ) => ( { ...c, items: e.target.value } ) ) }
							/>
						</label>
					) }
					{ used.volume && (
						<label className="wpsr-fld">
							<span>{ `${ __( 'Cart volume', 'wpactpro-shipping-rate-builder' ) } (${ meta?.dimension_unit || 'cm' }³)` }</span>
							<input
								type="number"
								className="wpsr-input wpsr-input--num"
								value={ cart.volume }
								onChange={ ( e ) => setCart( ( c ) => ( { ...c, volume: e.target.value } ) ) }
							/>
						</label>
					) }
					{ used.maxDimension && (
						<label className="wpsr-fld">
							<span>{ `${ __( 'Longest side in cart', 'wpactpro-shipping-rate-builder' ) } (${ meta?.dimension_unit || 'cm' })` }</span>
							<input
								type="number"
								className="wpsr-input wpsr-input--num"
								value={ cart.max_dimension }
								onChange={ ( e ) => setCart( ( c ) => ( { ...c, max_dimension: e.target.value } ) ) }
							/>
						</label>
					) }
					{ used.customer && (
						<label className="wpsr-fld">
							<span>{ __( 'Customer ID', 'wpactpro-shipping-rate-builder' ) }</span>
							<input
								type="number"
								className="wpsr-input wpsr-input--num"
								value={ cart.customer_id }
								onChange={ ( e ) => setCart( ( c ) => ( { ...c, customer_id: e.target.value } ) ) }
							/>
						</label>
					) }
					{ used.postcode && (
						<label className="wpsr-fld">
							<span>{ __( 'Destination country', 'wpactpro-shipping-rate-builder' ) }</span>
							<select
								className="wpsr-select"
								value={ cart.country || meta?.base_country || '' }
								onChange={ ( e ) => setCart( ( c ) => ( { ...c, country: e.target.value } ) ) }
							>
								{ ( meta?.countries || [] ).map( ( country ) => (
									<option key={ country.code } value={ country.code }>
										{ country.name }
									</option>
								) ) }
							</select>
						</label>
					) }
					{ used.postcode && (
						<label className="wpsr-fld">
							<span>{ __( 'Destination postcode', 'wpactpro-shipping-rate-builder' ) }</span>
							<input
								type="text"
								className="wpsr-input"
								value={ cart.postcode }
								onChange={ ( e ) => setCart( ( c ) => ( { ...c, postcode: e.target.value } ) ) }
							/>
						</label>
					) }
					{ used.city && (
						<label className="wpsr-fld">
							<span>{ __( 'Destination city', 'wpactpro-shipping-rate-builder' ) }</span>
							<input
								type="text"
								className="wpsr-input"
								value={ cart.city }
								onChange={ ( e ) => setCart( ( c ) => ( { ...c, city: e.target.value } ) ) }
							/>
						</label>
					) }
					<label className="wpsr-fld">
						<span>{ __( 'Destination zone', 'wpactpro-shipping-rate-builder' ) }</span>
						<select
							className="wpsr-select"
							value={ String( zoneId ) }
							onChange={ ( e ) => setZoneId( Number( e.target.value ) ) }
						>
							{ ( meta?.zones || [] ).map( ( zone ) => (
								<option key={ zone.id } value={ String( zone.id ) }>
									{ zone.name }
								</option>
							) ) }
						</select>
					</label>
				</div>
				{ anyPicker && (
					<div className="wpsr-cartgrid" style={ { marginTop: '14px' } }>
						{ used.products && (
							<div className="wpsr-fld wpsr-fld--picker">
								<span>{ __( 'Products in the cart', 'wpactpro-shipping-rate-builder' ) }</span>
								<ValuePicker
									kind="product"
									value={ cart.product_ids }
									meta={ meta }
									onChange={ ( product_ids ) => setCart( ( c ) => ( { ...c, product_ids } ) ) }
								/>
							</div>
						) }
						{ used.categories && (
							<div className="wpsr-fld wpsr-fld--picker">
								<span>{ __( 'Categories in the cart', 'wpactpro-shipping-rate-builder' ) }</span>
								<ValuePicker
									kind="category"
									value={ cart.category_ids }
									meta={ meta }
									onChange={ ( category_ids ) => setCart( ( c ) => ( { ...c, category_ids } ) ) }
								/>
							</div>
						) }
						{ used.classes && (
							<div className="wpsr-fld wpsr-fld--picker">
								<span>{ __( 'Shipping classes in the cart', 'wpactpro-shipping-rate-builder' ) }</span>
								<ValuePicker
									kind="shipping_class"
									value={ cart.shipping_classes }
									meta={ meta }
									onChange={ ( shipping_classes ) => setCart( ( c ) => ( { ...c, shipping_classes } ) ) }
								/>
							</div>
						) }
					</div>
				) }
				{ ( used.volume || used.maxDimension ) && (
					<label className="wpsr-checkline" style={ { marginTop: '14px' } }>
						<input
							type="checkbox"
							checked={ ( cart.missing_dimensions || [] ).length > 0 }
							onChange={ ( e ) =>
								setCart( ( c ) => ( {
									...c,
									missing_dimensions: e.target.checked
										? [ __( 'Test product', 'wpactpro-shipping-rate-builder' ) ]
										: [],
								} ) )
							}
						/>
						{ __( 'Some items have no dimensions set', 'wpactpro-shipping-rate-builder' ) }
					</label>
				) }
				<button
					type="button"
					className="wpsr-primary"
					style={ { marginTop: '18px' } }
					onClick={ run }
					disabled={ running }
				>
					<FlaskConical size={ 16 } />
					{ running
						? __( 'Running…', 'wpactpro-shipping-rate-builder' )
						: __( 'Run simulation', 'wpactpro-shipping-rate-builder' ) }
				</button>
				{ error && <div className="wpsr-err">{ error }</div> }
				</>
				) }
			</div>

			{ running && ! result && (
				<div className="wpsr-card" aria-busy="true">
					<span className="wpsr-skel" style={ { width: '110px', height: '15px', marginBottom: '16px' } } />
					{ [ 1, 2, 3 ].map( ( n ) => (
						<div key={ n } className="wpsr-trace">
							<span className="wpsr-skel" style={ { width: '70%', height: '13px' } } />
							<span className="wpsr-skel" style={ { width: '60%', height: '12px' } } />
							<span className="wpsr-skel" style={ { width: '80%', height: '12px' } } />
							<span className="wpsr-skel" style={ { width: '48px', height: '13px' } } />
						</div>
					) ) }
				</div>
			) }

			{ result && (
				<div className="wpsr-card">
					<div className="wpsr-card__title" style={ { marginBottom: '14px' } }>
						{ __( 'Trace results', 'wpactpro-shipping-rate-builder' ) }
					</div>
					{ result?.missing_dimensions?.length > 0 && (
						<div className="wpsr-err">
							{ sprintf(
								/* translators: %s: comma-separated product names. */
								_n(
									'Dimensional rules were skipped: %s has no dimensions set.',
									'Dimensional rules were skipped: %s have no dimensions set.',
									result.missing_dimensions.length,
									'wpactpro-shipping-rate-builder'
								),
								result.missing_dimensions.join( ', ' )
							) }
						</div>
					) }
					{ used.volume && ! meta?.settings?.dim_divisor && (
						<div className="wpsr-err">
							{ __(
								'No dimensional weight divisor is set — dimensional weight rules cannot match until you set one under Settings → Units.',
								'wpactpro-shipping-rate-builder'
							) }
						</div>
					) }
					<div className="wpsr-trace wpsr-trace--head">
						<div>{ __( 'Rule', 'wpactpro-shipping-rate-builder' ) }</div>
						<div>{ __( 'Status', 'wpactpro-shipping-rate-builder' ) }</div>
						<div>{ __( 'Detail', 'wpactpro-shipping-rate-builder' ) }</div>
						<div>{ __( 'Rate', 'wpactpro-shipping-rate-builder' ) }</div>
					</div>
					{ result.trace.map( ( row ) => {
						const status = traceStatus( row, meta );
						const StatusIcon = status.icon;
						const formula = row.matched ? rateFormula( row.rule_id ) : '';
						return (
							<div key={ row.rule_id } className="wpsr-trace">
								<div className="wpsr-trace__name">{ row.title }</div>
								<div className={ `wpsr-trace__status is-${ status.tone }` }>
									<StatusIcon size={ 13 } />
									{ status.label }
								</div>
								<div className="wpsr-trace__detail">{ status.detail }</div>
								<div className="wpsr-trace__rate">
									{ row.matched
										? `${ symbol }${ Number( row.cost ).toFixed( 2 ) }`
										: '—' }
									{ formula && (
										<span className="wpsr-trace__formula">{ formula }</span>
									) }
								</div>
							</div>
						);
					} ) }
					<div className="wpsr-outcome">
						<Flag size={ 16 } />
						<span>
							<strong>{ __( 'Resolved outcome:', 'wpactpro-shipping-rate-builder' ) }</strong>{ ' ' }
							{ outcomeText( result.outcome ) }
						</span>
					</div>
				</div>
			) }
		</>
	);
}
