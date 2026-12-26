import { __ } from '@wordpress/i18n';
import { applyFilters } from '@wordpress/hooks';
import { SelectControl, TextControl } from '@wordpress/components';
import AsyncMultiSelect from './AsyncMultiSelect';
import FieldError from './FieldError';
import TokenSelect from './TokenSelect';

const PLACEHOLDERS = {
	product: () => __( 'Search products…', 'wpactpro-shipping-rate-builder' ),
	category: () => __( 'Search categories…', 'wpactpro-shipping-rate-builder' ),
	tag: () => __( 'Search tags…', 'wpactpro-shipping-rate-builder' ),
	shipping_class: () => __( 'Search shipping classes…', 'wpactpro-shipping-rate-builder' ),
};

/**
 * Schema-driven value widget (doc 06: add-ons ship condition types with no UI
 * code — every kind renders from here).
 *
 * kinds: money | weight | volume | dimension | integer | number → numeric input (unit affix)
 *        product | category | tag | shipping_class → AsyncMultiSelect (20/page + Load more)
 *        text | date | time → plain input (typed by kind)
 *        select | multiselect → schema-supplied options
 *        lookup → AsyncMultiSelect against a schema-supplied source
 *        category_money → category picker + amount, value { categories, amount }
 * `between` operator → two bounded inputs.
 *
 * Numeric kinds never go below 0 and `integer` only takes whole numbers. The
 * inputs' min and step keep the browser's spinner within that; validate.js
 * and the server reject anything typed outside it on save.
 */

/** Shared props for every text-like input, so they all match the rest of WordPress. */
const FIELD = { __next40pxDefaultSize: true, __nextHasNoMarginBottom: true, hideLabelFromVision: true };

function NumberInput( { label, value, onChange, kind, invalid } ) {
	return (
		<TextControl
			{ ...FIELD }
			type="number"
			min={ 0 }
			step={ kind === 'integer' ? 1 : 'any' }
			inputMode={ kind === 'integer' ? 'numeric' : 'decimal' }
			label={ label }
			value={ value ?? '' }
			aria-invalid={ invalid || undefined }
			onChange={ onChange }
		/>
	);
}

export default function ValuePicker( { kind, operator, value, options, source, placeholder, help, onChange, meta, error, label } ) {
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
				placeholder={ placeholder }
				help={ help }
				onChange={ onChange }
				meta={ meta }
				error={ error }
			/>
		);
	}

	const valueLabel = label || __( 'Value', 'wpactpro-shipping-rate-builder' );

	if ( [ 'product', 'category', 'tag', 'shipping_class' ].includes( kind ) ) {
		return (
			<div className="wpsr-value">
				<AsyncMultiSelect
					kind={ kind }
					values={ Array.isArray( value ) ? value : [] }
					onChange={ onChange }
					placeholder={ PLACEHOLDERS[ kind ]() }
					label={ valueLabel }
					hideLabel={ ! label }
				/>
				<FieldError>{ error }</FieldError>
			</div>
		);
	}

	if ( kind === 'category_money' ) {
		// Two inputs, one value: the categories to total and the amount to
		// compare against. Each half renders through this same component, so
		// the amount gets the currency affix and the between pair for free.
		const current = value && typeof value === 'object' && ! Array.isArray( value ) ? value : {};
		return (
			<div className="wpsr-value wpsr-value--stack">
				<AsyncMultiSelect
					kind="category"
					values={ Array.isArray( current.categories ) ? current.categories : [] }
					onChange={ ( categories ) => onChange( { ...current, categories } ) }
					placeholder={ PLACEHOLDERS.category() }
					label={ __( 'Categories', 'wpactpro-shipping-rate-builder' ) }
					hideLabel
				/>
				<ValuePicker
					kind="money"
					operator={ operator }
					value={ current.amount ?? '' }
					meta={ meta }
					onChange={ ( amount ) => onChange( { ...current, amount } ) }
				/>
				<FieldError>{ error }</FieldError>
			</div>
		);
	}

	if ( kind === 'lookup' && source ) {
		return (
			<div className="wpsr-value">
				<AsyncMultiSelect
					kind={ source }
					values={ Array.isArray( value ) ? value : [] }
					onChange={ onChange }
					placeholder={ __( 'Search…', 'wpactpro-shipping-rate-builder' ) }
					label={ valueLabel }
					hideLabel={ ! label }
				/>
				<FieldError>{ error }</FieldError>
			</div>
		);
	}

	if ( kind === 'select' ) {
		return (
			<div className="wpsr-value">
				<SelectControl
					{ ...FIELD }
					label={ valueLabel }
					value={ value ?? '' }
					onChange={ onChange }
					options={ [
						...( value ? [] : [ { value: '', label: __( 'Select…', 'wpactpro-shipping-rate-builder' ) } ] ),
						...( options || [] ).map( ( o ) => ( { value: String( o.value ), label: o.label } ) ),
					] }
				/>
				<FieldError>{ error }</FieldError>
			</div>
		);
	}

	if ( kind === 'multiselect' ) {
		// Static options straight from the schema — no lookup, nothing to fetch.
		// Same control as the entity pickers so a rule row reads consistently.
		return (
			<div className="wpsr-value">
				<TokenSelect
					values={ Array.isArray( value ) ? value : [] }
					options={ options || [] }
					onChange={ onChange }
					label={ valueLabel }
					hideLabel={ ! label }
				/>
				<FieldError>{ error }</FieldError>
			</div>
		);
	}

	if ( kind === 'text' || kind === 'date' || kind === 'time' ) {
		const type = kind === 'text' ? 'text' : kind;
		if ( operator === 'between' && kind !== 'text' ) {
			const pair = Array.isArray( value ) ? value : [ '', '' ];
			return (
				<div className="wpsr-value">
					<div className="wpsr-range">
						<TextControl
							{ ...FIELD }
							type={ type }
							label={ __( 'From', 'wpactpro-shipping-rate-builder' ) }
							value={ pair[ 0 ] ?? '' }
							onChange={ ( next ) => onChange( [ next, pair[ 1 ] ?? '' ] ) }
						/>
						<span className="wpsr-range__sep">{ __( 'and', 'wpactpro-shipping-rate-builder' ) }</span>
						<TextControl
							{ ...FIELD }
							type={ type }
							label={ __( 'To', 'wpactpro-shipping-rate-builder' ) }
							value={ pair[ 1 ] ?? '' }
							onChange={ ( next ) => onChange( [ pair[ 0 ] ?? '', next ] ) }
						/>
					</div>
					<FieldError>{ error }</FieldError>
				</div>
			);
		}
		// A free-typed condition has to teach its own syntax: nothing else tells
		// a merchant that postcode patterns are comma-separated, or that
		// wildcards and ranges are accepted. Both hints come from the schema,
		// so conditions that set neither render exactly as before.
		return (
			<div className="wpsr-value">
				<TextControl
					{ ...FIELD }
					type={ type }
					label={ valueLabel }
					placeholder={ placeholder || undefined }
					help={ help || undefined }
					value={ Array.isArray( value ) ? '' : value ?? '' }
					onChange={ onChange }
				/>
				<FieldError>{ error }</FieldError>
			</div>
		);
	}

	const NUMERIC = [ 'money', 'weight', 'volume', 'dimension', 'integer', 'number' ];
	if ( ! NUMERIC.includes( kind ) ) {
		return (
			<div className="wpsr-value">
				<TextControl { ...FIELD } label={ valueLabel } disabled value="" onChange={ () => {} } />
				<FieldError>
					{ __(
						'This condition needs a newer version of the plugin.',
						'wpactpro-shipping-rate-builder'
					) }
				</FieldError>
			</div>
		);
	}

	// Volume and dimension share the store's dimension unit (doc: Settings →
	// Units) — the Simulator already follows this idiom, falling back to `cm`.
	// Volume is a cubed unit (mm³); longest side is linear (mm).
	const unit =
		kind === 'money'
			? meta?.currency?.symbol || ''
			: kind === 'weight'
				? meta?.weight_unit || 'kg'
				: kind === 'volume'
					? `${ meta?.dimension_unit || 'cm' }³`
					: kind === 'dimension'
						? meta?.dimension_unit || 'cm'
						: '';

	// A currency symbol reads before the amount; measurement units after it.
	const prefix = kind === 'money' ? unit : '';
	const suffix = kind === 'money' ? '' : unit;

	if ( operator === 'between' ) {
		const pair = Array.isArray( value ) ? value : [ '', '' ];
		return (
			<div className="wpsr-value">
				<div className="wpsr-range">
					{ prefix && <span className="wpsr-unit">{ prefix }</span> }
					<NumberInput
						kind={ kind }
						label={ __( 'From', 'wpactpro-shipping-rate-builder' ) }
						value={ pair[ 0 ] }
						invalid={ !! error }
						onChange={ ( next ) => onChange( [ next, pair[ 1 ] ?? '' ] ) }
					/>
					<span className="wpsr-range__sep">{ __( 'and', 'wpactpro-shipping-rate-builder' ) }</span>
					{ prefix && <span className="wpsr-unit">{ prefix }</span> }
					<NumberInput
						kind={ kind }
						label={ __( 'To', 'wpactpro-shipping-rate-builder' ) }
						value={ pair[ 1 ] }
						invalid={ !! error }
						onChange={ ( next ) => onChange( [ pair[ 0 ] ?? '', next ] ) }
					/>
						{ suffix && <span className="wpsr-unit">{ suffix }</span> }
				</div>
				{ help && <p className="wpsr-hint">{ help }</p> }
				<FieldError>{ error }</FieldError>
			</div>
		);
	}

	return (
		<div className="wpsr-value">
			<div className="wpsr-range">
				{ prefix && <span className="wpsr-unit">{ prefix }</span> }
				<NumberInput
					kind={ kind }
					label={ valueLabel }
					value={ Array.isArray( value ) ? '' : value }
					invalid={ !! error }
					onChange={ onChange }
				/>
				{ suffix && <span className="wpsr-unit">{ suffix }</span> }
			</div>
			{ help && <p className="wpsr-hint">{ help }</p> }
			<FieldError>{ error }</FieldError>
		</div>
	);
}
