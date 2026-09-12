import { useEffect, useRef, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { Notice } from '@wordpress/components';
import { Banknote, Package, Percent, Plus, Trash2, Weight } from 'lucide-react';
import { ruleSentence } from '../sentence';
import { groupsFrom, flattenGroups } from '../conditionGroups';
import ConditionRow from '../components/ConditionRow';
import ProUpsell from '../components/ProUpsell';
import TiersEditor from '../components/TiersEditor';
import Toggle from '../components/Toggle';
import * as api from '../api';

const COST_TYPES = [
	{ value: 'flat', icon: Banknote, label: () => __( 'Flat', 'wpactpro-shipping-rate-builder' ) },
	{ value: 'per_item', icon: Package, label: () => __( 'Per item', 'wpactpro-shipping-rate-builder' ) },
	{ value: 'per_weight', icon: Weight, label: () => __( 'Per weight', 'wpactpro-shipping-rate-builder' ) },
	{ value: 'percentage', icon: Percent, label: () => __( 'Percent', 'wpactpro-shipping-rate-builder' ) },
];

function SectionHead( { num, word, desc } ) {
	return (
		<div className="wpsr-sechead">
			<span className="wpsr-secnum">{ num }</span>
			<span className="wpsr-secword">{ word }</span>
			<span className="wpsr-secdesc">{ desc }</span>
		</div>
	);
}

/**
 * WHERE / WHEN / THEN / SHOW AS builder (v2 design): numbered section cards,
 * cost-type tiles, saved from the global header button. The draft document is
 * owned by App so the live preview column can evaluate it.
 */
export default function Builder( { meta, notify, ruleId, doc, setDoc, registerSave, onBack, onSaved } ) {
	const [ errors, setErrors ] = useState( {} );
	const [ saving, setSaving ] = useState( false );
	const [ saveError, setSaveError ] = useState( '' );
	const saveRef = useRef();

	useEffect( () => {
		if ( ruleId && ! doc ) {
			api.getRule( ruleId ).then( ( row ) => setDoc( row.document || {}, false ) );
		}
	}, [ ruleId ] );

	const save = async () => {
		setSaving( true );
		setErrors( {} );
		setSaveError( '' );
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
			onSaved( savedId );
			return true;
		} catch ( err ) {
			setErrors( err?.data?.fields || {} );
			setSaveError( err?.message || __( 'The rule couldn’t be saved.', 'wpactpro-shipping-rate-builder' ) );
			return false;
		} finally {
			setSaving( false );
		}
	};
	saveRef.current = save;

	useEffect( () => {
		registerSave( { saving, onSave: () => saveRef.current() } );
		return () => registerSave( null );
	}, [ saving, registerSave ] );

	if ( ! doc ) {
		// Skeleton mirrors the builder layout so cards don't jump into place.
		return (
			<div aria-busy="true">
				<span className="wpsr-skel" style={ { width: '110px', height: '13px', marginBottom: '12px' } } />
				<div className="wpsr-card wpsr-namecard">
					<div className="wpsr-namecard__top">
						<span className="wpsr-skel" style={ { width: '40%', height: '22px' } } />
						<span className="wpsr-skel" style={ { width: '44px', height: '24px', borderRadius: '999px', marginLeft: 'auto' } } />
					</div>
					<span className="wpsr-skel" style={ { width: '55%', height: '12px', marginTop: '10px' } } />
				</div>
				{ [ 40, 60, 34 ].map( ( width, n ) => (
					<div key={ n } className="wpsr-card">
						<div className="wpsr-sechead">
							<span className="wpsr-skel" style={ { width: '24px', height: '24px', borderRadius: '50%' } } />
							<span className="wpsr-skel" style={ { width: '64px', height: '12px' } } />
							<span className="wpsr-skel" style={ { width: '170px', height: '11px' } } />
						</div>
						<span className="wpsr-skel" style={ { width: `${ width }%`, height: '38px' } } />
					</div>
				) ) }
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
	const amountSuffix =
		costType === 'percentage'
			? __( '% of subtotal', 'wpactpro-shipping-rate-builder' )
			: costType === 'per_weight'
				? sprintf(
					/* translators: %s: weight unit (kg/lb). */
					__( 'per %s', 'wpactpro-shipping-rate-builder' ),
					meta?.weight_unit || 'kg'
				)
				: costType === 'per_item'
					? __( 'per item', 'wpactpro-shipping-rate-builder' )
					: '';

	return (
		<>
			<button type="button" className="wpsr-backlink" onClick={ onBack }>
				← { __( 'Back to Rules', 'wpactpro-shipping-rate-builder' ) }
			</button>

			{ saveError && (
				<Notice status="error" isDismissible={ false }>
					{ saveError }
				</Notice>
			) }

			<div className="wpsr-card wpsr-namecard">
				<div className="wpsr-namecard__top">
					<input
						className="wpsr-nameinput"
						value={ doc.title || '' }
						placeholder={ __( 'Rule name', 'wpactpro-shipping-rate-builder' ) }
						onChange={ ( e ) => patch( { title: e.target.value } ) }
					/>
					{ /*
					  * Three states where there used to be two. A select rather
					  * than a toggle plus a checkbox: shadow is not a modifier
					  * on active, it is a third thing a rule can be, and a
					  * control that says so is harder to misread.
					  */ }
					{ meta?.capabilities?.shadow_mode ? (
						<div className="wpsr-activetog">
							<span>{ __( 'Status', 'wpactpro-shipping-rate-builder' ) }</span>
							<select
								className="wpsr-select"
								aria-label={ __( 'Rule status', 'wpactpro-shipping-rate-builder' ) }
								value={ doc.status || 'active' }
								onChange={ ( e ) => patch( { status: e.target.value } ) }
							>
								<option value="active">{ __( 'Active', 'wpactpro-shipping-rate-builder' ) }</option>
								<option value="shadow">{ __( 'Shadow — test without charging', 'wpactpro-shipping-rate-builder' ) }</option>
								<option value="inactive">{ __( 'Inactive', 'wpactpro-shipping-rate-builder' ) }</option>
							</select>
						</div>
					) : (
						<div className="wpsr-activetog">
							<span>{ __( 'Active', 'wpactpro-shipping-rate-builder' ) }</span>
							<Toggle
								checked={ doc.status !== 'inactive' }
								onChange={ ( on ) => patch( { status: on ? 'active' : 'inactive' } ) }
								label={ __( 'Active', 'wpactpro-shipping-rate-builder' ) }
							/>
						</div>
					) }
				</div>
				{ errors.title && <div className="wpsr-err">{ errors.title }</div> }
				<div className="wpsr-namecard__sentence">❝ { ruleSentence( doc, meta ) } ❞</div>
			</div>

			<div className="wpsr-card">
				<SectionHead
					num="1"
					word={ __( 'WHERE', 'wpactpro-shipping-rate-builder' ) }
					desc={ __( '— which zones this rule applies to', 'wpactpro-shipping-rate-builder' ) }
				/>
				<div className="wpsr-radios">
					<label className="wpsr-radioline">
						<input
							type="radio"
							name="wpsr-zone-scope"
							checked={ doc.zone_scope !== 'selected' }
							onChange={ () => patch( { zone_scope: 'all' } ) }
						/>
						{ __( 'All zones', 'wpactpro-shipping-rate-builder' ) }
					</label>
					<label className="wpsr-radioline">
						<input
							type="radio"
							name="wpsr-zone-scope"
							checked={ doc.zone_scope === 'selected' }
							onChange={ () => patch( { zone_scope: 'selected' } ) }
						/>
						{ __( 'Selected zones', 'wpactpro-shipping-rate-builder' ) }
					</label>
				</div>
				{ doc.zone_scope === 'selected' && (
					<div className="wpsr-zonelist">
						{ ( meta?.zones || [] ).map( ( zone ) => (
							<label key={ zone.id } className="wpsr-checkline">
								<input
									type="checkbox"
									checked={ ( doc.zones || [] ).includes( zone.id ) }
									onChange={ ( e ) =>
										patch( {
											zones: e.target.checked
												? [ ...( doc.zones || [] ), zone.id ]
												: ( doc.zones || [] ).filter( ( id ) => id !== zone.id ),
										} )
									}
								/>
								{ zone.name }
							</label>
						) ) }
					</div>
				) }
			</div>

			<div className="wpsr-card">
				<SectionHead
					num="2"
					word={ __( 'WHEN', 'wpactpro-shipping-rate-builder' ) }
					desc={ __( '— all conditions must match', 'wpactpro-shipping-rate-builder' ) }
				/>
				{ groups.map( ( group, groupIndex ) => (
					<div key={ groupIndex }>
						{ groupIndex > 0 && (
							<div className="wpsr-group-or">
								<span>{ __( 'OR', 'wpactpro-shipping-rate-builder' ) }</span>
							</div>
						) }
						<div className="wpsr-group">
							{ groups.length > 1 && (
								<div className="wpsr-group__head">
									<button
										type="button"
										className="wpsr-icon-btn wpsr-icon-btn--danger"
										aria-label={ __( 'Remove group', 'wpactpro-shipping-rate-builder' ) }
										onClick={ () => removeGroup( groupIndex ) }
									>
										<Trash2 size={ 15 } />
									</button>
								</div>
							) }
							<div className="wpsr-conds">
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
							</div>
							<button
								type="button"
								className="wpsr-addbtn"
								onClick={ () =>
									updateGroupConditions( groupIndex, ( conditions ) => [
										...conditions,
										{ type: 'cart_subtotal', operator: 'at_least', value: '' },
									] )
								}
							>
								<Plus size={ 16 } />
								{ __( 'AND condition', 'wpactpro-shipping-rate-builder' ) }
							</button>
						</div>
					</div>
				) ) }
				{ flattenGroups( groups ).length === 0 && (
					<p className="wpsr-hint">
						{ __( 'No conditions — this rule applies to every order.', 'wpactpro-shipping-rate-builder' ) }
					</p>
				) }
				{ meta?.capabilities?.condition_groups && (
					<button
						type="button"
						className="wpsr-addbtn"
						onClick={ () =>
							patch( {
								condition_groups: [ ...groupsFrom( doc ), { conditions: [] } ],
							} )
						}
					>
						{ __( '+ OR group', 'wpactpro-shipping-rate-builder' ) }
					</button>
				) }
				<ProUpsell features={ meta?.pro_features } />
			</div>

			<div className="wpsr-card">
				<SectionHead
					num="3"
					word={ __( 'THEN', 'wpactpro-shipping-rate-builder' ) }
					desc={ __( '— what to charge', 'wpactpro-shipping-rate-builder' ) }
				/>
				<div className="wpsr-tiles">
					{ COST_TYPES.map( ( type ) => {
						const Icon = type.icon;
						return (
							<button
								key={ type.value }
								type="button"
								className={ `wpsr-tile ${ costType === type.value ? 'is-selected' : '' }` }
								onClick={ () => patchCost( { type: type.value } ) }
							>
								<Icon size={ 17 } />
								<span>{ type.label() }</span>
							</button>
						);
					} ) }
				</div>
				<div className="wpsr-amount">
					{ costType !== 'percentage' && (
						<span className="wpsr-amount__affix">{ symbol }</span>
					) }
					<input
						type="number"
						className="wpsr-input wpsr-amount__input"
						value={ doc.cost?.amount ?? '' }
						placeholder="0.00"
						onChange={ ( e ) => patchCost( { amount: e.target.value } ) }
					/>
					{ amountSuffix && <span className="wpsr-amount__affix">{ amountSuffix }</span> }
				</div>
				{ ( errors[ 'cost.amount' ] || errors[ 'cost.type' ] ) && (
					<div className="wpsr-err">
						{ errors[ 'cost.amount' ] || errors[ 'cost.type' ] }
					</div>
				) }
				<TiersEditor
					tiers={ doc.cost?.tiers || [] }
					meta={ meta }
					error={ errors[ 'cost.tiers' ] }
					onChange={ ( tiers ) => patchCost( { tiers } ) }
				/>
				<div className="wpsr-freeline">
					<label className="wpsr-checkline">
						<input
							type="checkbox"
							checked={ freeOverEnabled }
							onChange={ ( e ) => patchCost( { free_over: e.target.checked ? 100 : null } ) }
						/>
						{ __( 'Free when cart total ≥', 'wpactpro-shipping-rate-builder' ) } { symbol }
					</label>
					<input
						type="number"
						className="wpsr-input wpsr-freeline__input"
						value={ doc.cost?.free_over ?? '' }
						placeholder="0.00"
						disabled={ ! freeOverEnabled }
						onChange={ ( e ) => patchCost( { free_over: e.target.value } ) }
					/>
				</div>
			</div>

			<div className="wpsr-card">
				<SectionHead
					num="4"
					word={ __( 'SHOW AS', 'wpactpro-shipping-rate-builder' ) }
					desc={ __( '— label at checkout', 'wpactpro-shipping-rate-builder' ) }
				/>
				<div className="wpsr-fld">
					<span>{ __( 'Label at checkout', 'wpactpro-shipping-rate-builder' ) }</span>
					<input
						className="wpsr-input wpsr-input--label"
						value={ doc.display?.label || '' }
						placeholder={ __( 'e.g. Heavy item delivery', 'wpactpro-shipping-rate-builder' ) }
						onChange={ ( e ) => patchDisplay( { label: e.target.value } ) }
					/>
				</div>
				<div className="wpsr-fld">
					<span>{ __( 'Description (optional tooltip)', 'wpactpro-shipping-rate-builder' ) }</span>
					<input
						className="wpsr-input"
						value={ doc.display?.description || '' }
						onChange={ ( e ) => patchDisplay( { description: e.target.value } ) }
					/>
				</div>
				<ProUpsell features={ meta?.pro_features } group="workflow" />
				<div className="wpsr-behaviours">
				{ meta?.capabilities?.surcharge_rules && (
					<label className="wpsr-checkline">
						<input
							type="checkbox"
							checked={ !! doc.behavior?.surcharge }
							onChange={ ( e ) =>
								patch( {
									behavior: { ...doc.behavior, surcharge: e.target.checked },
								} )
							}
						/>
						{ __(
							'Add this to other rates instead of offering its own — a handling fee, not a delivery option',
							'wpactpro-shipping-rate-builder'
						) }
					</label>
				) }
				<label className="wpsr-checkline">
					<input
						type="checkbox"
						checked={ !! doc.behavior?.hide_others }
						/*
						 * Spread the existing behavior rather than replacing it:
						 * this object now carries more than one flag, and
						 * replacing it here would silently clear the other.
						 */
						onChange={ ( e ) =>
							patch( {
								behavior: { ...doc.behavior, hide_others: e.target.checked },
							} )
						}
					/>
					{ __( 'When this rule applies, hide other shipping methods', 'wpactpro-shipping-rate-builder' ) }
				</label>
				</div>
			</div>
		</>
	);
}
