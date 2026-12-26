import { useEffect, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import {
	Button,
	Card,
	CardBody,
	CardHeader,
	CheckboxControl,
	Notice,
	RadioControl,
	SelectControl,
	Spinner,
	TextControl,
	ToggleControl,
} from '@wordpress/components';
import { plus, trash } from '@wordpress/icons';
import { ruleSentence } from '../sentence';
import { groupsFrom, flattenGroups } from '../conditionGroups';
import { validateRule } from '../validate';
import ConditionRow from '../components/ConditionRow';
import FieldError from '../components/FieldError';
import Preview from '../components/Preview';
import ProUpsell from '../components/ProUpsell';
import TiersEditor from '../components/TiersEditor';
import * as api from '../api';

const FIELD = { __next40pxDefaultSize: true, __nextHasNoMarginBottom: true };

function Section( { title, description, children } ) {
	return (
		<Card className="wpsr-card">
			<CardHeader>
				<div>
					<h3 className="wpsr-heading">{ title }</h3>
					{ description && <p className="wpsr-card-description">{ description }</p> }
				</div>
			</CardHeader>
			<CardBody>{ children }</CardBody>
		</Card>
	);
}

/**
 * The rule editor: Where / When / Then / Show as, each a WordPress Card, with
 * the checkout preview beside them. The draft document is owned by App so it
 * survives a trip to the Simulator.
 *
 * Validation runs in the browser before every save (validate.js mirrors the
 * server's checks), and again on the server. After the first attempt the
 * messages follow the merchant's edits, so a fixed field clears at once.
 */
export default function Builder( { meta, notify, ruleId, doc, setDoc, cart, onBack, onSaved } ) {
	const [ serverErrors, setServerErrors ] = useState( {} );
	const [ attempted, setAttempted ] = useState( false );
	const [ saving, setSaving ] = useState( false );
	const [ saveError, setSaveError ] = useState( '' );

	useEffect( () => {
		if ( ruleId && ! doc ) {
			api.getRule( ruleId ).then( ( row ) => setDoc( row.document || {}, false ) );
		}
	}, [ ruleId ] );

	const errors = attempted ? { ...serverErrors, ...validateRule( doc, meta ) } : serverErrors;

	const save = async () => {
		setAttempted( true );
		setServerErrors( {} );
		setSaveError( '' );
		if ( Object.keys( validateRule( doc, meta ) ).length ) {
			setSaveError( __( 'The rule wasn’t saved. Fix the fields marked below.', 'wpactpro-shipping-rate-builder' ) );
			return false;
		}
		setSaving( true );
		try {
			let savedId = ruleId;
			if ( ruleId ) {
				await api.updateRule( ruleId, doc );
			} else {
				// Adopt the new id. Staying on the builder without it would make
				// the next save create a second rule instead of updating this
				// one — silently, every time.
				savedId = ( await api.createRule( doc ) )?.id ?? null;
			}
			notify( __( 'Rule saved.', 'wpactpro-shipping-rate-builder' ) );
			setAttempted( false );
			onSaved( savedId );
			return true;
		} catch ( err ) {
			setServerErrors( err?.data?.fields || {} );
			setSaveError( err?.message || __( 'The rule couldn’t be saved.', 'wpactpro-shipping-rate-builder' ) );
			return false;
		} finally {
			setSaving( false );
		}
	};

	if ( ! doc ) {
		return (
			<div className="wpsr-loading" aria-busy="true">
				<Spinner />
				{ __( 'Loading rule…', 'wpactpro-shipping-rate-builder' ) }
			</div>
		);
	}

	const patch = ( partial ) => setDoc( ( current ) => ( { ...current, ...partial } ) );
	const patchCost = ( partial ) => patch( { cost: { ...doc.cost, ...partial } } );
	const patchDisplay = ( partial ) => patch( { display: { ...doc.display, ...partial } } );

	const groups = groupsFrom( doc );
	const updateGroupConditions = ( groupIndex, updater ) =>
		patch( {
			condition_groups: groups.map( ( g, gi ) =>
				gi === groupIndex ? { conditions: updater( g.conditions ) } : g
			),
		} );
	const removeGroup = ( groupIndex ) =>
		patch( {
			condition_groups: groups.filter( ( _, gi ) => gi !== groupIndex ),
		} );

	const freeOverEnabled = doc.cost?.free_over != null && doc.cost?.free_over !== '';
	const symbol = meta?.currency?.symbol || '$';
	const costType = doc.cost?.type || 'flat';
	const weightUnit = meta?.weight_unit || 'kg';
	const costTypes = [
		{ value: 'flat', label: __( 'A flat amount per order', 'wpactpro-shipping-rate-builder' ) },
		{ value: 'per_item', label: __( 'An amount per item', 'wpactpro-shipping-rate-builder' ) },
		{
			value: 'per_weight',
			label: sprintf(
				/* translators: %s: weight unit (kg/lb). */
				__( 'An amount per %s', 'wpactpro-shipping-rate-builder' ),
				weightUnit
			),
		},
		/*
		 * Pro. Also listed for a rule that already uses it, so editing that rule
		 * on a site without the licence shows its real cost type rather than an
		 * empty select.
		 */
		...( meta?.capabilities?.dimensional_cost || costType === 'per_billable_weight'
			? [
				{
					value: 'per_billable_weight',
					label: sprintf(
						/* translators: %s: weight unit (kg/lb). Billable weight is the larger of actual and dimensional weight. */
						__( 'An amount per billable %s', 'wpactpro-shipping-rate-builder' ),
						weightUnit
					),
				},
			]
			: [] ),
		{ value: 'percentage', label: __( 'A percentage of the cart subtotal', 'wpactpro-shipping-rate-builder' ) },
	];
	const amountLabel =
		costType === 'percentage'
			? __( 'Percentage (%)', 'wpactpro-shipping-rate-builder' )
			: sprintf(
				/* translators: %s: currency symbol. */
				__( 'Amount (%s)', 'wpactpro-shipping-rate-builder' ),
				symbol
			);
	const saveButton = (
		<Button
			__next40pxDefaultSize
			variant="primary"
			onClick={ save }
			isBusy={ saving }
			disabled={ saving }
		>
			{ saving ? __( 'Saving…', 'wpactpro-shipping-rate-builder' ) : __( 'Save rule', 'wpactpro-shipping-rate-builder' ) }
		</Button>
	);

	return (
		<div className="wpsr-builder">
			<div className="wpsr-toolbar">
				<Button __next40pxDefaultSize variant="tertiary" onClick={ onBack }>
					{ __( '← Back to rules', 'wpactpro-shipping-rate-builder' ) }
				</Button>
				{ saveButton }
			</div>

			{ saveError && (
				<Notice status="error" isDismissible={ false }>
					{ saveError }
				</Notice>
			) }

			<div className="wpsr-columns">
				<div className="wpsr-columns__main">
					<Card className="wpsr-card">
						<CardBody>
							<TextControl
								{ ...FIELD }
								label={ __( 'Rule name', 'wpactpro-shipping-rate-builder' ) }
								value={ doc.title || '' }
								aria-invalid={ !! errors.title || undefined }
								onChange={ ( title ) => patch( { title } ) }
							/>
							<FieldError>{ errors.title }</FieldError>
							{ /*
							  * Three states where there used to be two. A select rather
							  * than a toggle plus a checkbox: shadow is not a modifier
							  * on active, it is a third thing a rule can be, and a
							  * control that says so is harder to misread.
							  */ }
							<div className="wpsr-field">
								{ meta?.capabilities?.shadow_mode ? (
									<SelectControl
										{ ...FIELD }
										label={ __( 'Status', 'wpactpro-shipping-rate-builder' ) }
										value={ doc.status || 'active' }
										onChange={ ( status ) => patch( { status } ) }
										options={ [
											{ value: 'active', label: __( 'Active', 'wpactpro-shipping-rate-builder' ) },
											{ value: 'shadow', label: __( 'Shadow — test without charging', 'wpactpro-shipping-rate-builder' ) },
											{ value: 'inactive', label: __( 'Inactive', 'wpactpro-shipping-rate-builder' ) },
										] }
									/>
								) : (
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Active', 'wpactpro-shipping-rate-builder' ) }
										checked={ doc.status !== 'inactive' }
										onChange={ ( on ) => patch( { status: on ? 'active' : 'inactive' } ) }
									/>
								) }
							</div>
							<p className="wpsr-sentence">
								<strong>{ __( 'Summary:', 'wpactpro-shipping-rate-builder' ) }</strong> { ruleSentence( doc, meta ) }
							</p>
						</CardBody>
					</Card>

					<Section
						title={ __( 'Where', 'wpactpro-shipping-rate-builder' ) }
						description={ __( 'The shipping zones this rule applies to.', 'wpactpro-shipping-rate-builder' ) }
					>
						<RadioControl
							label={ __( 'Zones', 'wpactpro-shipping-rate-builder' ) }
							hideLabelFromVision
							selected={ doc.zone_scope === 'selected' ? 'selected' : 'all' }
							options={ [
								{ value: 'all', label: __( 'All zones', 'wpactpro-shipping-rate-builder' ) },
								{ value: 'selected', label: __( 'Selected zones', 'wpactpro-shipping-rate-builder' ) },
							] }
							onChange={ ( zone_scope ) => patch( { zone_scope } ) }
						/>
						{ doc.zone_scope === 'selected' && (
							<fieldset className="wpsr-zones">
								<legend className="screen-reader-text">{ __( 'Selected zones', 'wpactpro-shipping-rate-builder' ) }</legend>
								{ ( meta?.zones || [] ).map( ( zone ) => (
									<CheckboxControl
										key={ zone.id }
										__nextHasNoMarginBottom
										label={ zone.name }
										checked={ ( doc.zones || [] ).includes( zone.id ) }
										onChange={ ( checked ) =>
											patch( {
												zones: checked
													? [ ...( doc.zones || [] ), zone.id ]
													: ( doc.zones || [] ).filter( ( id ) => id !== zone.id ),
											} )
										}
									/>
								) ) }
							</fieldset>
						) }
					</Section>

					<Section
						title={ __( 'When', 'wpactpro-shipping-rate-builder' ) }
						description={ __( 'The rule applies when every condition in a group matches.', 'wpactpro-shipping-rate-builder' ) }
					>
						{ groups.map( ( group, groupIndex ) => (
							<div key={ groupIndex }>
								{ groupIndex > 0 && (
									<p className="wpsr-or">{ __( 'or', 'wpactpro-shipping-rate-builder' ) }</p>
								) }
								<div className={ groups.length > 1 ? 'wpsr-group is-grouped' : 'wpsr-group' }>
									{ groups.length > 1 && (
										<div className="wpsr-group__head">
											<Button
												__next40pxDefaultSize
												variant="tertiary"
												icon={ trash }
												isDestructive
												onClick={ () => removeGroup( groupIndex ) }
											>
												{ __( 'Remove group', 'wpactpro-shipping-rate-builder' ) }
											</Button>
										</div>
									) }
									{ group.conditions.map( ( condition, index ) => (
										<ConditionRow
											key={ index }
											condition={ condition }
											meta={ meta }
											errors={ errors }
											index={ index }
											groupIndex={ groupIndex }
											onChange={ ( next ) => updateGroupConditions( groupIndex, ( conditions ) => conditions.map( ( c, i ) => ( i === index ? next : c ) ) ) }
											onRemove={ () => updateGroupConditions( groupIndex, ( conditions ) => conditions.filter( ( _, i ) => i !== index ) ) }
										/>
									) ) }
									<Button
										__next40pxDefaultSize
										variant="secondary"
										icon={ plus }
										onClick={ () =>
											updateGroupConditions( groupIndex, ( conditions ) => [
												...conditions,
												{ type: 'cart_subtotal', operator: 'at_least', value: '' },
											] )
										}
									>
										{ __( 'Add condition', 'wpactpro-shipping-rate-builder' ) }
									</Button>
								</div>
							</div>
						) ) }
						{ flattenGroups( groups ).length === 0 && (
							<p className="wpsr-hint">
								{ __( 'No conditions — this rule applies to every order.', 'wpactpro-shipping-rate-builder' ) }
							</p>
						) }
						{ meta?.capabilities?.condition_groups && (
							<Button
								__next40pxDefaultSize
								variant="link"
								onClick={ () =>
									patch( {
										condition_groups: [ ...groupsFrom( doc ), { conditions: [] } ],
									} )
								}
							>
								{ __( 'Add an “or” group', 'wpactpro-shipping-rate-builder' ) }
							</Button>
						) }
						<ProUpsell features={ meta?.pro_features } />
					</Section>

					<Section
						title={ __( 'Then', 'wpactpro-shipping-rate-builder' ) }
						description={ __( 'What to charge when the rule applies.', 'wpactpro-shipping-rate-builder' ) }
					>
						<div className="wpsr-field-row">
							<SelectControl
								{ ...FIELD }
								label={ __( 'Charge', 'wpactpro-shipping-rate-builder' ) }
								value={ costType }
								options={ costTypes }
								onChange={ ( type ) => patchCost( { type } ) }
							/>
							<TextControl
								{ ...FIELD }
								type="number"
								min={ 0 }
								step="any"
								label={ amountLabel }
								value={ doc.cost?.amount ?? '' }
								aria-invalid={ !! errors[ 'cost.amount' ] || undefined }
								onChange={ ( amount ) => patchCost( { amount } ) }
							/>
						</div>
						<FieldError>{ errors[ 'cost.amount' ] || errors[ 'cost.type' ] }</FieldError>

						{ costType !== 'per_item' && (
							<>
								<TextControl
									{ ...FIELD }
									type="number"
									min={ 0 }
									step="any"
									label={ sprintf(
										/* translators: %s: currency symbol. */
										__( 'Plus, per item (%s)', 'wpactpro-shipping-rate-builder' ),
										symbol
									) }
									help={ __( 'Optional. Added once for every item in the cart, on top of the amount above.', 'wpactpro-shipping-rate-builder' ) }
									value={ doc.cost?.per_item_extra || '' }
									aria-invalid={ !! errors[ 'cost.per_item_extra' ] || undefined }
									onChange={ ( per_item_extra ) => patchCost( { per_item_extra } ) }
								/>
								<FieldError>{ errors[ 'cost.per_item_extra' ] }</FieldError>
							</>
						) }

						<TiersEditor
							tiers={ doc.cost?.tiers || [] }
							meta={ meta }
							errors={ errors }
							onChange={ ( tiers ) => patchCost( { tiers } ) }
						/>

						<div className="wpsr-field">
							<CheckboxControl
								__nextHasNoMarginBottom
								label={ __( 'Free when the cart subtotal reaches an amount', 'wpactpro-shipping-rate-builder' ) }
								checked={ freeOverEnabled }
								onChange={ ( checked ) => patchCost( { free_over: checked ? 100 : null } ) }
							/>
							{ freeOverEnabled && (
								<div className="wpsr-field-row wpsr-field-row--narrow">
									<TextControl
										{ ...FIELD }
										type="number"
										min={ 0 }
										step="any"
										label={ sprintf(
											/* translators: %s: currency symbol. */
											__( 'Free from (%s)', 'wpactpro-shipping-rate-builder' ),
											symbol
										) }
										value={ doc.cost?.free_over ?? '' }
										aria-invalid={ !! errors[ 'cost.free_over' ] || undefined }
										onChange={ ( free_over ) => patchCost( { free_over } ) }
									/>
								</div>
							) }
							<FieldError>{ errors[ 'cost.free_over' ] }</FieldError>
						</div>
					</Section>

					<Section
						title={ __( 'Show as', 'wpactpro-shipping-rate-builder' ) }
						description={ __( 'How the rate appears to customers at checkout.', 'wpactpro-shipping-rate-builder' ) }
					>
						<TextControl
							{ ...FIELD }
							label={ __( 'Label at checkout', 'wpactpro-shipping-rate-builder' ) }
							placeholder={ __( 'e.g. Heavy item delivery', 'wpactpro-shipping-rate-builder' ) }
							help={ __( 'Leave blank to use the rule name.', 'wpactpro-shipping-rate-builder' ) }
							value={ doc.display?.label || '' }
							onChange={ ( label ) => patchDisplay( { label } ) }
						/>
						<TextControl
							{ ...FIELD }
							label={ __( 'Delivery time', 'wpactpro-shipping-rate-builder' ) }
							placeholder={ __( 'e.g. 2–3 working days', 'wpactpro-shipping-rate-builder' ) }
							help={ __( 'Optional. Shown under the rate.', 'wpactpro-shipping-rate-builder' ) }
							value={ doc.display?.delivery_time || '' }
							onChange={ ( delivery_time ) => patchDisplay( { delivery_time } ) }
						/>
						<TextControl
							{ ...FIELD }
							label={ __( 'Description', 'wpactpro-shipping-rate-builder' ) }
							placeholder={ __( 'e.g. Tracked, signature on delivery', 'wpactpro-shipping-rate-builder' ) }
							help={ __( 'Optional. Shown under the rate once the customer selects it.', 'wpactpro-shipping-rate-builder' ) }
							value={ doc.display?.description || '' }
							onChange={ ( description ) => patchDisplay( { description } ) }
						/>
						<ProUpsell features={ meta?.pro_features } group="workflow" />
						<div className="wpsr-field">
							{ meta?.capabilities?.surcharge_rules && (
								<CheckboxControl
									__nextHasNoMarginBottom
									label={ __(
										'Add this to other rates instead of offering its own — a handling fee, not a delivery option',
										'wpactpro-shipping-rate-builder'
									) }
									checked={ !! doc.behavior?.surcharge }
									onChange={ ( surcharge ) =>
										patch( { behavior: { ...doc.behavior, surcharge } } )
									}
								/>
							) }
							{ /*
							  * Spread the existing behavior rather than replacing it:
							  * this object now carries more than one flag, and
							  * replacing it here would silently clear the other.
							  */ }
							<CheckboxControl
								__nextHasNoMarginBottom
								label={ __( 'When this rule applies, hide other shipping methods', 'wpactpro-shipping-rate-builder' ) }
								checked={ !! doc.behavior?.hide_others }
								onChange={ ( hide_others ) =>
									patch( { behavior: { ...doc.behavior, hide_others } } )
								}
							/>
						</div>
					</Section>

					<div className="wpsr-toolbar wpsr-toolbar--end">{ saveButton }</div>
				</div>

				<div className="wpsr-columns__side">
					<Preview doc={ doc } cart={ cart } meta={ meta } />
				</div>
			</div>
		</div>
	);
}
