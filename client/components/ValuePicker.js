import { __ } from '@wordpress/i18n';
import { applyFilters } from '@wordpress/hooks';
import AsyncMultiSelect from './AsyncMultiSelect';
import TokenSelect from './TokenSelect';

const PLACEHOLDERS = {
	product: () => __( 'Search products…', 'wpactpro-shipping-rate-builder' ),
	category: () => __( 'Search categories…', 'wpactpro-shipping-rate-builder' ),
	shipping_class: () => __( 'Search shipping classes…', 'wpactpro-shipping-rate-builder' ),
};

/**
 * Schema-driven value widget (doc 06: add-ons ship condition types with no UI
 * code — every kind renders from here).
 *
 * kinds: money | weight | integer | number → numeric input (unit affix)
 *        product | category | shipping_class → AsyncMultiSelect (20/page + Load more)
 *        text | date | time → plain input (typed by kind)
 *        select | multiselect → schema-supplied options
 *        lookup → AsyncMultiSelect against a schema-supplied source
 * `between` operator → two bounded inputs.
 */
export default function ValuePicker( { kind, operator, value, options, source, onChange, meta, error } ) {
	// Escape hatch: an add-on bundle can supply a renderer for a kind the
	// built-in primitives cannot express. Registered via wp.hooks so a
	// component can win over every built-in branch below, including the
	// unknown-kind fallback. Returns null unless something is registered.
	//
	// Filter: wpactproSR.valueRenderer
	//   ( CustomRenderer: React.ComponentType|null, kind: string, operator: string ) => React.ComponentType|null
	//
	// The winning component is rendered with the full set of ValuePicker
	// props: kind, operator, value, options, source, onChange, meta, error.
	const CustomRenderer = applyFilters( 'wpactproSR.valueRenderer', null, kind, operator );
	if ( CustomRenderer ) {
		return (
			<CustomRenderer
				kind={ kind }
				operator={ operator }
				value={ value }
				options={ options }
				source={ source }
				onChange={ onChange }
				meta={ meta }
				error={ error }
			/>
		);
	}

	if ( [ 'product', 'category', 'shipping_class' ].includes( kind ) ) {
		return (
			<div>
				<AsyncMultiSelect
					kind={ kind }
					values={ Array.isArray( value ) ? value : [] }
					onChange={ onChange }
					placeholder={ PLACEHOLDERS[ kind ]() }
				/>
				{ error && <div className="wpsr-err">{ error }</div> }
			</div>
		);
	}

	if ( kind === 'lookup' && source ) {
		return (
			<div>
				<AsyncMultiSelect
					kind={ source }
					values={ Array.isArray( value ) ? value : [] }
					onChange={ onChange }
					placeholder={ __( 'Search…', 'wpactpro-shipping-rate-builder' ) }
				/>
				{ error && <div className="wpsr-err">{ error }</div> }
			</div>
		);
	}

	if ( kind === 'select' ) {
		return (
			<div className="wpsr-valwrap">
				<select
					className="wpsr-select"
					aria-label={ __( 'Value', 'wpactpro-shipping-rate-builder' ) }
					value={ value ?? '' }
					onChange={ ( e ) => onChange( e.target.value ) }
				>
					{ ! value && (
						<option value="">
							{ __( 'Select…', 'wpactpro-shipping-rate-builder' ) }
						</option>
					) }
					{ ( options || [] ).map( ( o ) => (
						<option key={ o.value } value={ o.value }>{ o.label }</option>
					) ) }
				</select>
				{ error && <div className="wpsr-err">{ error }</div> }
			</div>
		);
	}

	if ( kind === 'multiselect' ) {
		// Static options straight from the schema — no lookup, nothing to fetch.
		// Same control as the entity pickers so a rule row reads consistently.
		return (
			<div>
				<TokenSelect
					values={ Array.isArray( value ) ? value : [] }
					options={ options || [] }
					onChange={ onChange }
				/>
				{ error && <div className="wpsr-err">{ error }</div> }
			</div>
		);
	}

	if ( kind === 'text' || kind === 'date' || kind === 'time' ) {
		const type = kind === 'text' ? 'text' : kind;
		if ( operator === 'between' && kind !== 'text' ) {
			const pair = Array.isArray( value ) ? value : [ '', '' ];
			return (
				<div className="wpsr-valwrap">
					<input
						type={ type }
						className="wpsr-input"
						aria-label={ __( 'From', 'wpactpro-shipping-rate-builder' ) }
						value={ pair[ 0 ] ?? '' }
						onChange={ ( e ) => onChange( [ e.target.value, pair[ 1 ] ?? '' ] ) }
					/>
					<span className="wpsr-valwrap__sep">–</span>
					<input
						type={ type }
						className="wpsr-input"
						aria-label={ __( 'To', 'wpactpro-shipping-rate-builder' ) }
						value={ pair[ 1 ] ?? '' }
						onChange={ ( e ) => onChange( [ pair[ 0 ] ?? '', e.target.value ] ) }
					/>
					{ error && <div className="wpsr-err">{ error }</div> }
				</div>
			);
		}
		return (
			<div className="wpsr-valwrap">
				<input
					type={ type }
					className="wpsr-input"
					aria-label={ __( 'Value', 'wpactpro-shipping-rate-builder' ) }
					value={ Array.isArray( value ) ? '' : value ?? '' }
					onChange={ ( e ) => onChange( e.target.value ) }
				/>
				{ error && <div className="wpsr-err">{ error }</div> }
			</div>
		);
	}

	const NUMERIC = [ 'money', 'weight', 'integer', 'number' ];
	if ( ! NUMERIC.includes( kind ) ) {
		return (
			<div className="wpsr-valwrap">
				<input
					type="text"
					className="wpsr-input"
					aria-label={ __( 'Value', 'wpactpro-shipping-rate-builder' ) }
					disabled
					value=""
				/>
				<div className="wpsr-err">
					{ __(
						'This condition needs a newer version of the plugin.',
						'wpactpro-shipping-rate-builder'
					) }
				</div>
			</div>
		);
	}

	const unit =
		kind === 'money'
			? meta?.currency?.symbol || ''
			: kind === 'weight'
				? meta?.weight_unit || 'kg'
				: '';

	if ( operator === 'between' ) {
		const pair = Array.isArray( value ) ? value : [ '', '' ];
		return (
			<div className="wpsr-valwrap">
				<input
					type="number"
					className="wpsr-input wpsr-input--num"
					aria-label={ __( 'From', 'wpactpro-shipping-rate-builder' ) }
					value={ pair[ 0 ] ?? '' }
					onChange={ ( e ) => onChange( [ e.target.value, pair[ 1 ] ?? '' ] ) }
				/>
				<span className="wpsr-valwrap__sep">–</span>
				<input
					type="number"
					className="wpsr-input wpsr-input--num"
					aria-label={ __( 'To', 'wpactpro-shipping-rate-builder' ) }
					value={ pair[ 1 ] ?? '' }
					onChange={ ( e ) => onChange( [ pair[ 0 ] ?? '', e.target.value ] ) }
				/>
				{ unit && <span className="wpsr-valwrap__unit">{ unit }</span> }
				{ error && <div className="wpsr-err">{ error }</div> }
			</div>
		);
	}

	return (
		<div className="wpsr-valwrap">
			<input
				type="number"
				className="wpsr-input wpsr-input--num"
				aria-label={ __( 'Value', 'wpactpro-shipping-rate-builder' ) }
				value={ Array.isArray( value ) ? '' : value ?? '' }
				onChange={ ( e ) => onChange( e.target.value ) }
			/>
			{ unit && <span className="wpsr-valwrap__unit">{ unit }</span> }
			{ error && <div className="wpsr-err">{ error }</div> }
		</div>
	);
}
