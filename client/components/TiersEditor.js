import { __, sprintf } from '@wordpress/i18n';
import { Plus, Trash2 } from 'lucide-react';
import Toggle from './Toggle';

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
 * Additive tier rows on the THEN card (legacy "Extra Shipping Price" parity —
 * the "Cost Per" checkbox became the explicit per-unit toggle). Free cap: 5.
 */
export default function TiersEditor( { tiers = [], onChange, meta, error } ) {
	const enabled = tiers.length > 0;
	const symbol = meta?.currency?.symbol || '$';

	const patchTier = ( index, partial ) =>
		onChange( tiers.map( ( tier, i ) => ( i === index ? { ...tier, ...partial } : tier ) ) );

	return (
		<div className="wpsr-tiers">
			<label className="wpsr-checkline">
				<input
					type="checkbox"
					checked={ enabled }
					onChange={ ( e ) =>
						onChange(
							e.target.checked
								? [ { metric: 'item_quantity', min: 1, max: '', amount: 1, per_unit: false } ]
								: []
						)
					}
				/>
				{ __( 'Add tiered extras — amounts added on top of the price above, based on quantity, weight or subtotal ranges', 'wpactpro-shipping-rate-builder' ) }
			</label>
			{ enabled &&
				tiers.map( ( tier, index ) => (
					<div key={ index } className="wpsr-tier">
					<div className="wpsr-tierrow">
						<select
							className="wpsr-select"
							aria-label={ __( 'Tier metric', 'wpactpro-shipping-rate-builder' ) }
							value={ tier.metric }
							onChange={ ( e ) => patchTier( index, { metric: e.target.value } ) }
						>
							{ METRICS( meta ).map( ( metric ) => (
								<option key={ metric.value } value={ metric.value }>
									{ metric.label }
								</option>
							) ) }
						</select>
						<span className="wpsr-tierrow__word">{ __( 'from', 'wpactpro-shipping-rate-builder' ) }</span>
						<input
							type="number"
							className="wpsr-input wpsr-input--num"
							aria-label={ __( 'From', 'wpactpro-shipping-rate-builder' ) }
							value={ tier.min ?? '' }
							onChange={ ( e ) => patchTier( index, { min: e.target.value } ) }
						/>
						<span className="wpsr-tierrow__word">{ __( 'to', 'wpactpro-shipping-rate-builder' ) }</span>
						<input
							type="number"
							className="wpsr-input wpsr-input--num"
							aria-label={ __( 'To (blank = no limit)', 'wpactpro-shipping-rate-builder' ) }
							placeholder={ __( 'no limit', 'wpactpro-shipping-rate-builder' ) }
							value={ tier.max ?? '' }
							onChange={ ( e ) => patchTier( index, { max: e.target.value } ) }
						/>
						<span className="wpsr-tierrow__word">
							{ __( 'add', 'wpactpro-shipping-rate-builder' ) } { symbol }
						</span>
						<input
							type="number"
							className="wpsr-input wpsr-input--num"
							aria-label={ __( 'Amount to add', 'wpactpro-shipping-rate-builder' ) }
							value={ tier.amount ?? '' }
							onChange={ ( e ) => patchTier( index, { amount: e.target.value } ) }
						/>
						<span className="wpsr-tierrow__word">{ __( 'per unit', 'wpactpro-shipping-rate-builder' ) }</span>
						<Toggle
							checked={ !! tier.per_unit }
							onChange={ ( per_unit ) => patchTier( index, { per_unit } ) }
							label={ __( 'Per unit', 'wpactpro-shipping-rate-builder' ) }
						/>
						<button
							type="button"
							className="wpsr-icon-btn wpsr-icon-btn--danger"
							aria-label={ __( 'Remove tier', 'wpactpro-shipping-rate-builder' ) }
							onClick={ () => onChange( tiers.filter( ( _, i ) => i !== index ) ) }
						>
							<Trash2 size={ 14 } />
						</button>
					</div>
					<div className="wpsr-tierhint">{ tierSentence( tier, meta, symbol ) }</div>
					</div>
				) ) }
			{ enabled && tiers.length < MAX_TIERS && (
				<button
					type="button"
					className="wpsr-addbtn wpsr-addbtn--sm"
					onClick={ () =>
						onChange( [
							...tiers,
							{ metric: 'item_quantity', min: 1, max: '', amount: 1, per_unit: false },
						] )
					}
				>
					<Plus size={ 15 } />
					{ __( 'Add tier', 'wpactpro-shipping-rate-builder' ) }
				</button>
			) }
			{ enabled && tiers.length >= MAX_TIERS && (
				<p className="wpsr-hint">{ __( 'Up to 5 tiers per rule.', 'wpactpro-shipping-rate-builder' ) }</p>
			) }
			{ error && <div className="wpsr-err">{ error }</div> }
		</div>
	);
}
