import { __, sprintf } from '@wordpress/i18n';
import { Button, CheckboxControl, SelectControl, TextControl, ToggleControl } from '@wordpress/components';
import { plus, trash } from '@wordpress/icons';
import FieldError from './FieldError';

const FIELD = { __next40pxDefaultSize: true, __nextHasNoMarginBottom: true };

const MAX_TIERS = 5;

const METRICS = ( meta ) => [
	{ value: 'item_quantity', label: __( 'Item quantity', 'wpactpro-shipping-rate-builder' ) },
	{ value: 'cart_weight', label: `${ __( 'Cart weight', 'wpactpro-shipping-rate-builder' ) } (${ meta?.weight_unit || 'kg' })` },
	{ value: 'cart_subtotal', label: __( 'Cart subtotal', 'wpactpro-shipping-rate-builder' ) },
];

/**
 * Live restatement of one tier — mirrors Calculator.php exactly: the amount is
 * added on top of the base price when the metric is in range; "per unit"
 * multiplies it by the whole cart's metric (every item / kg / currency unit).
 */
function tierSentence( tier, meta, symbol ) {
	const amount = `${ symbol }${ Number( tier.amount || 0 ).toFixed( 2 ) }`;
	const weightUnit = meta?.weight_unit || 'kg';
	const metricLabel = {
		item_quantity: __( 'the cart has', 'wpactpro-shipping-rate-builder' ),
		cart_weight: __( 'the cart weighs', 'wpactpro-shipping-rate-builder' ),
		cart_subtotal: __( 'the cart subtotal is', 'wpactpro-shipping-rate-builder' ),
	}[ tier.metric ] || __( 'the cart has', 'wpactpro-shipping-rate-builder' );
	const unit = {
		item_quantity: __( 'items', 'wpactpro-shipping-rate-builder' ),
		cart_weight: weightUnit,
		cart_subtotal: symbol,
	}[ tier.metric ] || '';
	const min = tier.min === '' || tier.min == null ? 0 : tier.min;
	const noMax = tier.max === '' || tier.max == null;
	const range = noMax
		? sprintf(
			/* translators: 1: minimum value, 2: unit (items/kg/currency). */
			__( '%1$s %2$s or more', 'wpactpro-shipping-rate-builder' ),
			min,
			unit
		)
		: sprintf(
			/* translators: 1: minimum value, 2: maximum value, 3: unit (items/kg/currency). */
			__( '%1$s–%2$s %3$s', 'wpactpro-shipping-rate-builder' ),
			min,
			tier.max,
			unit
		);
	const perUnitText = {
		item_quantity: __( 'for every item in the cart', 'wpactpro-shipping-rate-builder' ),
		cart_weight: sprintf(
			/* translators: %s: weight unit. */
			__( 'for every %s of total cart weight', 'wpactpro-shipping-rate-builder' ),
			weightUnit
		),
		cart_subtotal: sprintf(
			/* translators: %s: one unit of the store currency, e.g. "$1". */
			__( 'for every %s of the subtotal', 'wpactpro-shipping-rate-builder' ),
			symbol + '1'
		),
	}[ tier.metric ] || '';
	return tier.per_unit
		? sprintf(
			/* translators: 1: amount, 2: "for every item…" phrase, 3: "the cart has" phrase, 4: range. */
			__( 'Adds %1$s %2$s when %3$s %4$s.', 'wpactpro-shipping-rate-builder' ),
			amount,
			perUnitText,
			metricLabel,
			range
		)
		: sprintf(
			/* translators: 1: amount, 2: "the cart has" phrase, 3: range. */
			__( 'Adds %1$s once when %2$s %3$s.', 'wpactpro-shipping-rate-builder' ),
			amount,
			metricLabel,
			range
		);
}

/**
 * Additive tier rows on the cost card (legacy "Extra Shipping Price" parity —
 * the "Cost Per" checkbox became the explicit per-unit toggle). Free cap: 5.
 *
 * `errors` is the builder's error map; each row reads its own
 * `cost.tiers.{index}` entry, and `cost.tiers` covers the list as a whole.
 */
export default function TiersEditor( { tiers = [], onChange, meta, errors = {} } ) {
	const enabled = tiers.length > 0;
	const symbol = meta?.currency?.symbol || '$';

	const patchTier = ( index, partial ) =>
		onChange( tiers.map( ( tier, i ) => ( i === index ? { ...tier, ...partial } : tier ) ) );

	const newTier = () => ( { metric: 'item_quantity', min: 1, max: '', amount: 1, per_unit: false } );

	return (
		<div className="wpsr-tiers">
			<CheckboxControl
				__nextHasNoMarginBottom
				label={ __( 'Add tiered extras', 'wpactpro-shipping-rate-builder' ) }
				help={ __( 'Amounts added on top of the price above, based on quantity, weight or subtotal ranges.', 'wpactpro-shipping-rate-builder' ) }
				checked={ enabled }
				onChange={ ( checked ) => onChange( checked ? [ newTier() ] : [] ) }
			/>
			{ enabled &&
				tiers.map( ( tier, index ) => {
					const error = errors[ `cost.tiers.${ index }` ];
					return (
						<div key={ index } className="wpsr-tier">
							<div className="wpsr-tier__row">
								<SelectControl
									{ ...FIELD }
									label={ __( 'Based on', 'wpactpro-shipping-rate-builder' ) }
									value={ tier.metric }
									onChange={ ( metric ) => patchTier( index, { metric } ) }
									options={ METRICS( meta ) }
								/>
								<TextControl
									{ ...FIELD }
									type="number"
									min={ 0 }
									step="any"
									label={ __( 'From', 'wpactpro-shipping-rate-builder' ) }
									value={ tier.min ?? '' }
									aria-invalid={ !! error || undefined }
									onChange={ ( min ) => patchTier( index, { min } ) }
								/>
								<TextControl
									{ ...FIELD }
									type="number"
									min={ 0 }
									step="any"
									label={ __( 'To', 'wpactpro-shipping-rate-builder' ) }
									placeholder={ __( 'No limit', 'wpactpro-shipping-rate-builder' ) }
									value={ tier.max ?? '' }
									aria-invalid={ !! error || undefined }
									onChange={ ( max ) => patchTier( index, { max } ) }
								/>
								<TextControl
									{ ...FIELD }
									type="number"
									min={ 0 }
									step="any"
									label={ sprintf(
										/* translators: %s: currency symbol. */
										__( 'Add (%s)', 'wpactpro-shipping-rate-builder' ),
										symbol
									) }
									value={ tier.amount ?? '' }
									aria-invalid={ !! error || undefined }
									onChange={ ( amount ) => patchTier( index, { amount } ) }
								/>
								<div className="wpsr-tier__toggle">
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Per unit', 'wpactpro-shipping-rate-builder' ) }
										checked={ !! tier.per_unit }
										onChange={ ( per_unit ) => patchTier( index, { per_unit } ) }
									/>
								</div>
								<Button
									__next40pxDefaultSize
									icon={ trash }
									isDestructive
									label={ __( 'Remove tier', 'wpactpro-shipping-rate-builder' ) }
									onClick={ () => onChange( tiers.filter( ( _, i ) => i !== index ) ) }
								/>
							</div>
							<p className="wpsr-hint">{ tierSentence( tier, meta, symbol ) }</p>
							<FieldError>{ error }</FieldError>
						</div>
					);
				} ) }
			{ enabled && tiers.length < MAX_TIERS && (
				<Button
					__next40pxDefaultSize
					variant="secondary"
					icon={ plus }
					onClick={ () => onChange( [ ...tiers, newTier() ] ) }
				>
					{ __( 'Add tier', 'wpactpro-shipping-rate-builder' ) }
				</Button>
			) }
			{ enabled && tiers.length >= MAX_TIERS && (
				<p className="wpsr-hint">{ __( 'Up to 5 tiers per rule.', 'wpactpro-shipping-rate-builder' ) }</p>
			) }
			<FieldError>{ errors[ 'cost.tiers' ] }</FieldError>
		</div>
	);
}
