import { useEffect, useMemo, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import {
	Button,
	Card,
	CardBody,
	CardHeader,
	CheckboxControl,
	Notice,
	SelectControl,
	Spinner,
	TextControl,
} from '@wordpress/components';
import { Icon, check, closeSmall, info } from '@wordpress/icons';
import ValuePicker from '../components/ValuePicker';
import { rateSummary } from '../sentence';
import { groupsFrom, flattenGroups } from '../conditionGroups';
import * as api from '../api';

const SKIP_TEXT = {
	inactive: () => __( 'Rule is disabled', 'wpactpro-shipping-rate-builder' ),
	zone: () => __( 'Not targeted at this zone', 'wpactpro-shipping-rate-builder' ),
	invalid: () => __( 'Invalid configuration — edit the rule to fix it', 'wpactpro-shipping-rate-builder' ),
	error: () => __( 'Rule errored and was skipped', 'wpactpro-shipping-rate-builder' ),
	// Same wording as addon/Admin/DecisionMetaBox.php.
	unpriced: ( row ) =>
		row.unpriced_reason === 'no_divisor'
			? __( 'No dimensional weight divisor set — add it on the Settings tab', 'wpactpro-shipping-rate-builder' )
			: __( 'A product in the cart has no dimensions, so billable weight could not be measured', 'wpactpro-shipping-rate-builder' ),
};

function traceStatus( row, meta ) {
	if ( row.matched ) {
		return {
			icon: check,
			tone: 'match',
			label: __( 'Matched', 'wpactpro-shipping-rate-builder' ),
			detail: __( 'All conditions passed', 'wpactpro-shipping-rate-builder' ),
		};
	}
	if ( row.skip_reason === 'condition_failed' ) {
		const schema = meta?.schemas?.[ row.failed_condition?.type ];
		return {
			icon: closeSmall,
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
		icon: info,
		tone: 'skip',
		label: __( 'Skipped', 'wpactpro-shipping-rate-builder' ),
		detail: ( SKIP_TEXT[ row.skip_reason ] || ( () => __( 'Skipped', 'wpactpro-shipping-rate-builder' ) ) )( row ),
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
		tags: false,
		variations: false,
		attributes: false,
		classes: false,
		volume: false,
		maxDimension: false,
		postcode: false,
		city: false,
		customer: false,
		dimensionalWeight: false,
		// Category ids whose subtotal some rule compares, in first-seen order.
		categorySubtotals: [],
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
			} else if ( condition.type === 'contains_tag' ) {
				used.tags = true;
			} else if ( condition.type === 'contains_variation' ) {
				used.variations = true;
			} else if ( condition.type === 'contains_attribute' ) {
				used.attributes = true;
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
			} else if ( condition.type === 'category_subtotal' ) {
				for ( const id of condition.value?.categories || [] ) {
					if ( ! used.categorySubtotals.includes( Number( id ) ) ) {
						used.categorySubtotals.push( Number( id ) );
					}
				}
			} else if ( condition.type === 'dimensional_weight' ) {
				// Derived from volume, not a measurement of its own — it lights
				// up the volume input rather than adding a fourth field.
				used.volume = true;
				used.dimensionalWeight = true;
			}
		}
		const cost = doc.cost || {};
		if ( cost.type === 'per_weight' ) {
			used.weight = true;
		}
		if ( cost.type === 'per_billable_weight' ) {
			// The larger of actual and dimensional weight: both inputs matter.
			used.weight = true;
			used.volume = true;
			used.dimensionalWeight = true;
		}
		if ( cost.type === 'per_item' || Number( cost.per_item_extra ) > 0 ) {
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

const FIELD = { __next40pxDefaultSize: true, __nextHasNoMarginBottom: true };

/** A test-cart quantity: never below 0, like the cart it stands in for. */
function NumberField( { label, value, onChange, integer = false } ) {
	return (
		<TextControl
			{ ...FIELD }
			type="number"
			min={ 0 }
			step={ integer ? 1 : 'any' }
			label={ label }
			value={ value ?? '' }
			onChange={ onChange }
		/>
	);
}

/**
 * One amount per category a Category subtotal rule reads, labelled with the
 * category's name. Stored on the cart as `category_subtotals`, an id → amount
 * map, which the simulate endpoint turns into one cart line per category.
 */
function CategorySubtotalInputs( { ids, cart, setCart, symbol } ) {
	const [ names, setNames ] = useState( {} );
	const key = ids.join( ',' );

	useEffect( () => {
		if ( ! ids.length ) {
			return;
		}
		api.resolveLookup( 'category', ids )
			.then( ( response ) =>
				setNames(
					Object.fromEntries(
						( response?.results || [] ).map( ( o ) => [ String( o.value ), o.label ] )
					)
				)
			)
			.catch( () => {} );
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ key ] );

	const amounts = cart.category_subtotals || {};
	return ids.map( ( id ) => (
		<NumberField
			key={ id }
			label={ sprintf(
				/* translators: 1: category name, 2: currency symbol. */
				__( '%1$s subtotal (%2$s)', 'wpactpro-shipping-rate-builder' ),
				names[ String( id ) ] ||
					sprintf(
						/* translators: %d: category id. */
						__( 'Category #%d', 'wpactpro-shipping-rate-builder' ),
						id
					),
				symbol
			) }
			value={ amounts[ id ] ?? '' }
			onChange={ ( next ) =>
				setCart( ( c ) => ( {
					...c,
					category_subtotals: { ...( c.category_subtotals || {} ), [ id ]: next },
				} ) )
			}
		/>
	) );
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
	const anyPicker =
		used.products || used.categories || used.tags || used.variations || used.attributes || used.classes;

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
			[ 'per_item', 'per_weight', 'per_billable_weight', 'percentage' ].includes( doc.cost.type ) ||
			Number( doc.cost.per_item_extra ) > 0 ||
			( doc.cost.tiers || [] ).length > 0;
		return structured ? rateSummary( doc, meta ) : '';
	};

	const set = ( key ) => ( next ) => setCart( ( c ) => ( { ...c, [ key ]: next } ) );

	return (
		<div className="wpsr-simulator">
			<Card className="wpsr-card">
				<CardHeader>
					<div>
						<h3 className="wpsr-heading">{ __( 'Test cart', 'wpactpro-shipping-rate-builder' ) }</h3>
						<p className="wpsr-card-description">
							{ __( 'Describe a cart, then run it through your saved rules to see which apply and what they charge.', 'wpactpro-shipping-rate-builder' ) }
							{ ! loading && (
								<>
									{ ' ' }
									{ __( 'Only the cart fields your rules actually use are shown.', 'wpactpro-shipping-rate-builder' ) }
								</>
							) }
						</p>
					</div>
				</CardHeader>
				<CardBody>
					{ loading && (
						<div className="wpsr-loading" aria-busy="true">
							<Spinner />
							{ __( 'Loading rules…', 'wpactpro-shipping-rate-builder' ) }
						</div>
					) }
					{ ! loading && (
						<>
							<div className="wpsr-cartgrid">
								<NumberField
									label={ `${ __( 'Subtotal', 'wpactpro-shipping-rate-builder' ) } (${ symbol })` }
									value={ cart.subtotal }
									onChange={ set( 'subtotal' ) }
								/>
								{ used.weight && (
									<NumberField
										label={ `${ __( 'Weight', 'wpactpro-shipping-rate-builder' ) } (${ meta?.weight_unit || 'kg' })` }
										value={ cart.weight }
										onChange={ set( 'weight' ) }
									/>
								) }
								<CategorySubtotalInputs
									ids={ used.categorySubtotals }
									cart={ cart }
									setCart={ setCart }
									symbol={ symbol }
								/>
								{ used.items && (
									<NumberField
										integer
										label={ __( 'Item count', 'wpactpro-shipping-rate-builder' ) }
										value={ cart.items }
										onChange={ set( 'items' ) }
									/>
								) }
								{ used.volume && (
									<NumberField
										label={ `${ __( 'Cart volume', 'wpactpro-shipping-rate-builder' ) } (${ meta?.dimension_unit || 'cm' }³)` }
										value={ cart.volume }
										onChange={ set( 'volume' ) }
									/>
								) }
								{ used.maxDimension && (
									<NumberField
										label={ `${ __( 'Longest side in cart', 'wpactpro-shipping-rate-builder' ) } (${ meta?.dimension_unit || 'cm' })` }
										value={ cart.max_dimension }
										onChange={ set( 'max_dimension' ) }
									/>
								) }
								{ used.customer && (
									<NumberField
										integer
										label={ __( 'Customer ID', 'wpactpro-shipping-rate-builder' ) }
										value={ cart.customer_id }
										onChange={ set( 'customer_id' ) }
									/>
								) }
								{ used.postcode && (
									<SelectControl
										{ ...FIELD }
										label={ __( 'Destination country', 'wpactpro-shipping-rate-builder' ) }
										value={ cart.country || meta?.base_country || '' }
										onChange={ set( 'country' ) }
										options={ ( meta?.countries || [] ).map( ( country ) => ( { value: country.code, label: country.name } ) ) }
									/>
								) }
								{ used.postcode && (
									<TextControl
										{ ...FIELD }
										label={ __( 'Destination postcode', 'wpactpro-shipping-rate-builder' ) }
										value={ cart.postcode }
										onChange={ set( 'postcode' ) }
									/>
								) }
								{ used.city && (
									<TextControl
										{ ...FIELD }
										label={ __( 'Destination city', 'wpactpro-shipping-rate-builder' ) }
										value={ cart.city }
										onChange={ set( 'city' ) }
									/>
								) }
								<SelectControl
									{ ...FIELD }
									label={ __( 'Destination zone', 'wpactpro-shipping-rate-builder' ) }
									value={ String( zoneId ) }
									onChange={ ( next ) => setZoneId( Number( next ) ) }
									options={ ( meta?.zones || [] ).map( ( zone ) => ( { value: String( zone.id ), label: zone.name } ) ) }
								/>
							</div>
							{ anyPicker && (
								<div className="wpsr-cartgrid wpsr-cartgrid--wide">
									{ used.products && (
										<ValuePicker
											kind="product"
											label={ __( 'Products in the cart', 'wpactpro-shipping-rate-builder' ) }
											value={ cart.product_ids }
											meta={ meta }
											onChange={ set( 'product_ids' ) }
										/>
									) }
									{ used.categories && (
										<ValuePicker
											kind="category"
											label={ __( 'Categories in the cart', 'wpactpro-shipping-rate-builder' ) }
											value={ cart.category_ids }
											meta={ meta }
											onChange={ set( 'category_ids' ) }
										/>
									) }
									{ used.tags && (
										<ValuePicker
											kind="tag"
											label={ __( 'Tags in the cart', 'wpactpro-shipping-rate-builder' ) }
											value={ cart.tag_ids }
											meta={ meta }
											onChange={ set( 'tag_ids' ) }
										/>
									) }
									{ used.variations && (
										<ValuePicker
											kind="lookup"
											source="variation"
											label={ __( 'Variations in the cart', 'wpactpro-shipping-rate-builder' ) }
											value={ cart.variation_ids }
											meta={ meta }
											onChange={ set( 'variation_ids' ) }
										/>
									) }
									{ used.attributes && (
										<ValuePicker
											kind="lookup"
											source="attribute_term"
											label={ __( 'Attribute values in the cart', 'wpactpro-shipping-rate-builder' ) }
											value={ cart.attribute_term_ids }
											meta={ meta }
											onChange={ set( 'attribute_term_ids' ) }
										/>
									) }
									{ used.classes && (
										<ValuePicker
											kind="shipping_class"
											label={ __( 'Shipping classes in the cart', 'wpactpro-shipping-rate-builder' ) }
											value={ cart.shipping_classes }
											meta={ meta }
											onChange={ set( 'shipping_classes' ) }
										/>
									) }
								</div>
							) }
							{ ( used.volume || used.maxDimension ) && (
								<div className="wpsr-field">
									<CheckboxControl
										__nextHasNoMarginBottom
										label={ __( 'Some items have no dimensions set', 'wpactpro-shipping-rate-builder' ) }
										checked={ ( cart.missing_dimensions || [] ).length > 0 }
										onChange={ ( checked ) =>
											setCart( ( c ) => ( {
												...c,
												missing_dimensions: checked
													? [ __( 'Test product', 'wpactpro-shipping-rate-builder' ) ]
													: [],
											} ) )
										}
									/>
								</div>
							) }
							<div className="wpsr-toolbar">
								<Button
									__next40pxDefaultSize
									variant="primary"
									onClick={ run }
									isBusy={ running }
									disabled={ running }
								>
									{ running
										? __( 'Running…', 'wpactpro-shipping-rate-builder' )
										: __( 'Run simulation', 'wpactpro-shipping-rate-builder' ) }
								</Button>
							</div>
							{ error && (
								<Notice status="error" isDismissible={ false }>
									{ error }
								</Notice>
							) }
						</>
					) }
				</CardBody>
			</Card>

			{ result && (
				<Card className="wpsr-card">
					<CardHeader>
						<h3 className="wpsr-heading">{ __( 'Results', 'wpactpro-shipping-rate-builder' ) }</h3>
					</CardHeader>
					<CardBody>
						{ result?.missing_dimensions?.length > 0 && (
							<Notice status="warning" isDismissible={ false }>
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
							</Notice>
						) }
						{ used.dimensionalWeight && ! meta?.settings?.dim_divisor && (
							<Notice status="warning" isDismissible={ false }>
								{ __(
									'Dimensional weight rules can’t apply until the divisor is set on the Settings tab.',
									'wpactpro-shipping-rate-builder'
								) }
							</Notice>
						) }
						<Notice status={ result.outcome.rates.length ? 'success' : 'warning' } isDismissible={ false }>
							<strong>{ __( 'At checkout:', 'wpactpro-shipping-rate-builder' ) }</strong>{ ' ' }
							{ outcomeText( result.outcome ) }
						</Notice>
						<table className="wp-list-table widefat striped wpsr-trace">
							<thead>
								<tr>
									<th scope="col">{ __( 'Rule', 'wpactpro-shipping-rate-builder' ) }</th>
									<th scope="col">{ __( 'Result', 'wpactpro-shipping-rate-builder' ) }</th>
									<th scope="col">{ __( 'Why', 'wpactpro-shipping-rate-builder' ) }</th>
									<th scope="col">{ __( 'Rate', 'wpactpro-shipping-rate-builder' ) }</th>
								</tr>
							</thead>
							<tbody>
								{ result.trace.length === 0 && (
									<tr>
										<td colSpan={ 4 }>{ __( 'There are no rules to check yet.', 'wpactpro-shipping-rate-builder' ) }</td>
									</tr>
								) }
								{ result.trace.map( ( row ) => {
									const status = traceStatus( row, meta );
									const formula = row.matched ? rateFormula( row.rule_id ) : '';
									return (
										<tr key={ row.rule_id }>
											<td>{ row.title }</td>
											<td className={ `wpsr-trace__status is-${ status.tone }` }>
												<Icon icon={ status.icon } size={ 20 } />
												{ status.label }
											</td>
											<td>{ status.detail }</td>
											<td>
												{ row.matched
													? `${ symbol }${ Number( row.cost ).toFixed( 2 ) }`
													: '—' }
												{ formula && (
													<span className="wpsr-trace__formula">{ formula }</span>
												) }
											</td>
										</tr>
									);
								} ) }
							</tbody>
						</table>
					</CardBody>
				</Card>
			) }
		</div>
	);
}
