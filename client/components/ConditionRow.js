import { __ } from '@wordpress/i18n';
import { Button, SelectControl } from '@wordpress/components';
import { trash } from '@wordpress/icons';
import ValuePicker from './ValuePicker';

const OPERATOR_LABELS = {
	over: __( 'is over', 'wpactpro-shipping-rate-builder' ),
	under: __( 'is under', 'wpactpro-shipping-rate-builder' ),
	at_least: __( 'is at least', 'wpactpro-shipping-rate-builder' ),
	at_most: __( 'is at most', 'wpactpro-shipping-rate-builder' ),
	between: __( 'is between', 'wpactpro-shipping-rate-builder' ),
	in: __( 'includes', 'wpactpro-shipping-rate-builder' ),
	not_in: __( 'does not include', 'wpactpro-shipping-rate-builder' ),
};

const FIELD = { __next40pxDefaultSize: true, __nextHasNoMarginBottom: true, hideLabelFromVision: true };

/**
 * One condition = one row = one natural-language operator (doc 11 legacy
 * lesson). Rendered entirely from meta.schemas — schema-driven builder.
 */
export default function ConditionRow( { condition, meta, errors, index, groupIndex = 0, onChange, onRemove } ) {
	const schemas = meta?.schemas || {};
	const schema = schemas[ condition.type ];
	const operators = schema?.operators || [];
	const kind = schema?.value?.kind || 'number';
	const err = ( path ) => errors?.[ `condition_groups.${ groupIndex }.conditions.${ index }.${ path }` ];
	const rowErrors = [ err( 'type' ), err( 'operator' ) ].filter( Boolean );

	const changeType = ( type ) => {
		const nextSchema = schemas[ type ];
		const nextOperator = nextSchema?.operators?.[ 0 ] || '';
		const nextKind = nextSchema?.value?.kind || 'number';
		let value = '';
		if ( [ 'product', 'category', 'shipping_class', 'lookup', 'multiselect' ].includes( nextKind ) ) {
			value = [];
		} else if ( nextKind === 'category_money' ) {
			value = { categories: [], amount: '' };
		}
		onChange( { type, operator: nextOperator, value } );
	};

	return (
		<div className="wpsr-condition">
			<div className="wpsr-condition__row">
				<div className="wpsr-condition__type">
					<SelectControl
						{ ...FIELD }
						label={ __( 'Condition', 'wpactpro-shipping-rate-builder' ) }
						value={ condition.type }
						onChange={ changeType }
						options={ Object.entries( schemas ).map( ( [ key, s ] ) => ( { value: key, label: s.label } ) ) }
					/>
				</div>
				<div className="wpsr-condition__operator">
					<SelectControl
						{ ...FIELD }
						label={ __( 'Comparison', 'wpactpro-shipping-rate-builder' ) }
						value={ condition.operator }
						onChange={ ( operator ) => onChange( { ...condition, operator } ) }
						options={ operators.map( ( op ) => ( { value: op, label: OPERATOR_LABELS[ op ] || op } ) ) }
					/>
				</div>
				<div className="wpsr-condition__value">
					<ValuePicker
						kind={ kind }
						source={ schema?.value?.source }
						options={ schema?.value?.options }
						placeholder={ schema?.value?.placeholder }
						help={ schema?.value?.help }
						operator={ condition.operator }
						value={ condition.value }
						meta={ meta }
						error={ err( 'value' ) }
						onChange={ ( value ) => onChange( { ...condition, value } ) }
					/>
				</div>
				<Button
					__next40pxDefaultSize
					icon={ trash }
					isDestructive
					label={ __( 'Remove condition', 'wpactpro-shipping-rate-builder' ) }
					onClick={ onRemove }
				/>
			</div>
			{ rowErrors.map( ( message ) => (
				<p key={ message } className="wpsr-hint wpsr-field-error" role="alert">
					{ message }
				</p>
			) ) }
		</div>
	);
}
