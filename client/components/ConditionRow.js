import { __ } from '@wordpress/i18n';
import { Trash2 } from 'lucide-react';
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
	const rowErrors = [ err( 'type' ), err( 'operator' ), err( 'value' ) ].filter( Boolean );

	const changeType = ( type ) => {
		const nextSchema = schemas[ type ];
		const nextOperator = nextSchema?.operators?.[ 0 ] || '';
		const nextKind = nextSchema?.value?.kind || 'number';
		onChange( {
			type,
			operator: nextOperator,
			value: [ 'product', 'category', 'shipping_class', 'lookup', 'multiselect' ].includes( nextKind )
				? []
				: '',
		} );
	};

	return (
		<div className="wpsr-cond">
			<div className="wpsr-condrow">
				<select
					className="wpsr-select"
					aria-label={ __( 'Condition', 'wpactpro-shipping-rate-builder' ) }
					value={ condition.type }
					onChange={ ( e ) => changeType( e.target.value ) }
				>
					{ Object.entries( schemas ).map( ( [ key, s ] ) => (
						<option key={ key } value={ key }>
							{ s.label }
						</option>
					) ) }
				</select>
				<select
					className="wpsr-select wpsr-select--op"
					aria-label={ __( 'Comparison', 'wpactpro-shipping-rate-builder' ) }
					value={ condition.operator }
					onChange={ ( e ) => onChange( { ...condition, operator: e.target.value } ) }
				>
					{ operators.map( ( op ) => (
						<option key={ op } value={ op }>
							{ OPERATOR_LABELS[ op ] || op }
						</option>
					) ) }
				</select>
				<div className="wpsr-condrow__value">
					<ValuePicker
						kind={ kind }
						source={ schema?.value?.source }
						options={ schema?.value?.options }
						placeholder={ schema?.value?.placeholder }
						help={ schema?.value?.help }
						operator={ condition.operator }
						value={ condition.value }
						meta={ meta }
						onChange={ ( value ) => onChange( { ...condition, value } ) }
					/>
				</div>
				<button
					type="button"
					className="wpsr-icon-btn wpsr-icon-btn--danger"
					aria-label={ __( 'Remove condition', 'wpactpro-shipping-rate-builder' ) }
					onClick={ onRemove }
				>
					<Trash2 size={ 15 } />
				</button>
			</div>
			{ rowErrors.map( ( message ) => (
				<div key={ message } className="wpsr-err">
					{ message }
				</div>
			) ) }
		</div>
	);
}
