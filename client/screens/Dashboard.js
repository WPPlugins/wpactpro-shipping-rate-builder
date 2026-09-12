import { useEffect, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { Modal } from '@wordpress/components';
import { EllipsisVertical, GripVertical, Info, Plus } from 'lucide-react';
import { ruleSentence, rateSummary } from '../sentence';
import GoalPicker from './GoalPicker';
import * as api from '../api';

function zoneLabel( doc, meta ) {
	if ( ! doc || doc.zone_scope !== 'selected' ) {
		return __( 'All zones', 'wpactpro-shipping-rate-builder' );
	}
	const names = ( doc.zones || [] )
		.map( ( id ) => meta?.zones?.find( ( z ) => z.id === id )?.name )
		.filter( Boolean );
	return names.length
		? names.join( ', ' )
		: __( 'No zones selected', 'wpactpro-shipping-rate-builder' );
}

export default function Dashboard( { meta, notify, onEdit, onCreate } ) {
	const [ rows, setRows ] = useState( null );
	const [ search, setSearch ] = useState( '' );
	const [ statusFilter, setStatusFilter ] = useState( 'all' );
	const [ pickerOpen, setPickerOpen ] = useState( false );
	const [ menuFor, setMenuFor ] = useState( null );
	const [ dragId, setDragId ] = useState( null );
	const [ dropId, setDropId ] = useState( null );

	const load = () => api.getRules().then( setRows );
	useEffect( () => {
		load();
	}, [] );

	const visible = ( rows || [] ).filter( ( row ) => {
		if ( search ) {
			const haystack = `${ row.document?.title || '' } ${ row.document?.display?.label || '' }`.toLowerCase();
			if ( ! haystack.includes( search.toLowerCase() ) ) {
				return false;
			}
		}
		if ( statusFilter !== 'all' && row.status !== statusFilter ) {
			return false;
		}
		return true;
	} );

	// Optimistic (doc 11): the row moves instantly, the server syncs in the
	// background, and we only reload (rollback) when the request fails.
	const applyOrder = async ( ordered ) => {
		const byId = Object.fromEntries( ( rows || [] ).map( ( r ) => [ r.id, r ] ) );
		setRows( ordered.map( ( id ) => byId[ id ] ).filter( Boolean ) );
		try {
			await api.reorderRules( ordered );
		} catch ( err ) {
			notify( __( 'Reordering failed — restoring the saved order.', 'wpactpro-shipping-rate-builder' ) );
			await load();
		}
	};

	const reorder = ( fromId, toId ) => {
		if ( fromId == null || fromId === toId ) {
			return;
		}
		const ordered = ( rows || [] ).map( ( r ) => r.id );
		const fromIdx = ordered.indexOf( fromId );
		const toIdx = ordered.indexOf( toId );
		if ( fromIdx < 0 || toIdx < 0 ) {
			return;
		}
		ordered.splice( toIdx, 0, ordered.splice( fromIdx, 1 )[ 0 ] );
		applyOrder( ordered );
	};

	const move = ( row, delta ) => {
		const ordered = ( rows || [] ).map( ( r ) => r.id );
		const index = ordered.indexOf( row.id );
		const target = index + delta;
		if ( target < 0 || target >= ordered.length ) {
			return;
		}
		[ ordered[ index ], ordered[ target ] ] = [ ordered[ target ], ordered[ index ] ];
		applyOrder( ordered );
	};

	const toggle = async ( row ) => {
		const doc = { ...row.document, status: row.status === 'active' ? 'inactive' : 'active' };
		await api.updateRule( row.id, doc );
		await load();
	};

	const remove = async ( row ) => {
		// eslint-disable-next-line no-alert
		if ( ! window.confirm( sprintf( /* translators: %s: rule name. */ __( 'Delete “%s”? This can’t be undone.', 'wpactpro-shipping-rate-builder' ), row.document?.title || row.id ) ) ) {
			return;
		}
		await api.deleteRule( row.id );
		notify( __( 'Rule deleted.', 'wpactpro-shipping-rate-builder' ) );
		await load();
	};

	const duplicate = async ( row ) => {
		await api.duplicateRule( row.id );
		notify( __( 'Rule duplicated (inactive until you enable it).', 'wpactpro-shipping-rate-builder' ) );
		await load();
	};

	const menuAction = ( fn ) => () => {
		setMenuFor( null );
		fn();
	};

	const resolutionText =
		meta?.settings?.resolution_mode === 'priority_only'
			? __( 'First matching rule wins.', 'wpactpro-shipping-rate-builder' )
			: __( 'Every matching rule offers its rate — the customer picks.', 'wpactpro-shipping-rate-builder' );

	if ( rows === null ) {
		// Skeleton mirrors the loaded layout so nothing jumps into place.
		return (
			<div className="wpsr-listcard" aria-busy="true">
				<div className="wpsr-listbar">
					<span className="wpsr-skel" style={ { width: '240px', height: '38px' } } />
					<span className="wpsr-skel" style={ { width: '130px', height: '38px' } } />
					<span className="wpsr-skel" style={ { width: '110px', height: '38px', marginLeft: 'auto' } } />
				</div>
				{ [ 1, 2, 3 ].map( ( n ) => (
					<div key={ n } className="wpsr-rrow">
						<span className="wpsr-skel" style={ { width: '16px', height: '16px' } } />
						<div className="wpsr-rmain">
							<span className="wpsr-skel" style={ { width: '38%', height: '14px' } } />
							<span className="wpsr-skel" style={ { width: '62%', height: '11px', marginTop: '7px' } } />
						</div>
						<span className="wpsr-skel wpsr-rzone" style={ { height: '12px' } } />
						<span className="wpsr-skel wpsr-rrate" style={ { height: '13px' } } />
						<span className="wpsr-skel" style={ { width: '32px', height: '32px' } } />
					</div>
				) ) }
				<div className="wpsr-listfoot">
					<span className="wpsr-skel" style={ { width: '45%', height: '11px' } } />
				</div>
			</div>
		);
	}

	if ( rows.length === 0 ) {
		return (
			<div className="wpsr-card">
				<div className="wpsr-card__title">
					{ __( 'Create your first rule', 'wpactpro-shipping-rate-builder' ) }
				</div>
				<div className="wpsr-card__desc" style={ { marginBottom: '14px' } }>
					{ __( 'Pick a goal — we’ll pre-fill a working rule you can adjust.', 'wpactpro-shipping-rate-builder' ) }
				</div>
				<GoalPicker onPick={ onCreate } />
			</div>
		);
	}

	return (
		<>
			<div className="wpsr-listcard">
				<div className="wpsr-listbar">
					<input
						type="search"
						className="wpsr-input wpsr-input--search"
						placeholder={ __( 'Search rules…', 'wpactpro-shipping-rate-builder' ) }
						value={ search }
						onChange={ ( e ) => setSearch( e.target.value ) }
					/>
					<select
						className="wpsr-select"
						value={ statusFilter }
						onChange={ ( e ) => setStatusFilter( e.target.value ) }
					>
						<option value="all">{ __( 'All statuses', 'wpactpro-shipping-rate-builder' ) }</option>
						<option value="active">{ __( 'Active', 'wpactpro-shipping-rate-builder' ) }</option>
						<option value="inactive">{ __( 'Inactive', 'wpactpro-shipping-rate-builder' ) }</option>
					</select>
					<button
						type="button"
						className="wpsr-primary"
						onClick={ () => setPickerOpen( true ) }
					>
						<Plus size={ 16 } />
						{ __( 'Add rule', 'wpactpro-shipping-rate-builder' ) }
					</button>
				</div>

				{ visible.length === 0 && (
					<div className="wpsr-listempty">
						{ __( 'No rules match your filters.', 'wpactpro-shipping-rate-builder' ) }
					</div>
				) }

				{ visible.map( ( row ) => (
					<div
						key={ row.id }
						className={ `wpsr-rrow ${ dragId === row.id ? 'is-dragging' : '' } ${ dropId === row.id && dragId !== row.id ? 'is-drop-target' : '' }` }
						draggable
						onDragStart={ () => setDragId( row.id ) }
						onDragOver={ ( e ) => {
							e.preventDefault();
							if ( dropId !== row.id ) {
								setDropId( row.id );
							}
						} }
						onDragEnd={ () => {
							setDragId( null );
							setDropId( null );
						} }
						onDrop={ () => {
							reorder( dragId, row.id );
							setDragId( null );
							setDropId( null );
						} }
					>
						<GripVertical size={ 16 } className="wpsr-grip" />
						<div className="wpsr-rmain">
							<div className="wpsr-rtop">
								<span
									className={ `wpsr-dot wpsr-dot--${ row.invalid ? 'attention' : row.status }` }
								/>
								<span className="wpsr-rname">
									{ row.document?.title ||
										sprintf( /* translators: %d: rule id. */ __( 'Rule #%d', 'wpactpro-shipping-rate-builder' ), row.id ) }
								</span>
								{ 'shadow' === row.status && (
									<span className="wpsr-tag wpsr-tag--shadow">
										{ __( 'Shadow', 'wpactpro-shipping-rate-builder' ) }
									</span>
								) }
								{ 'inactive' === row.status && (
									<span className="wpsr-tag">
										{ __( 'Inactive', 'wpactpro-shipping-rate-builder' ) }
									</span>
								) }
								{ row.invalid && (
									<span className="wpsr-tag wpsr-tag--warn">
										{ __( 'Needs attention', 'wpactpro-shipping-rate-builder' ) }
									</span>
								) }
								{ row.unreachable && (
									<span className="wpsr-tag wpsr-tag--warn">
										{ __( 'Never applies', 'wpactpro-shipping-rate-builder' ) }
									</span>
								) }
								{ ( row.zone_problem?.kind === 'no_zones' ||
									row.zone_problem?.kind === 'all_missing' ) && (
									<span className="wpsr-tag wpsr-tag--warn">
										{ __( 'No live zone', 'wpactpro-shipping-rate-builder' ) }
									</span>
								) }
							</div>
							<div className="wpsr-rsummary">
								{ row.document
									? ruleSentence( row.document, meta )
									: __( 'This rule can’t be read. Edit it to fix the configuration.', 'wpactpro-shipping-rate-builder' ) }
							</div>
							{ /*
							  * Names the rule doing the shadowing rather than
							  * saying only that something does: "which one?" is
							  * always the merchant's next question, and the fix
							  * — reorder, or narrow the rule above — depends
							  * entirely on the answer.
							  */ }
							{ /*
							  * Three messages, not one, because the fixes have
							  * nothing in common: choose some zones, re-point at
							  * a live one, or tidy a stale reference on a rule
							  * that still works. A single "zone problem" would
							  * make the merchant open the rule to find out which.
							  */ }
							{ row.zone_problem && (
								<div className="wpsr-rwarn">
									{ row.zone_problem.kind === 'no_zones' &&
										__(
											'This rule never applies: it is limited to selected zones, but no zones are selected.',
											'wpactpro-shipping-rate-builder'
										) }
									{ row.zone_problem.kind === 'all_missing' &&
										sprintf(
											/* translators: %s: comma-separated zone ids. */
											__(
												'This rule never applies: the zones it targets no longer exist (%s). They were probably deleted in WooCommerce → Settings → Shipping.',
												'wpactpro-shipping-rate-builder'
											),
											row.zone_problem.zones.join( ', ' )
										) }
									{ row.zone_problem.kind === 'some_missing' &&
										sprintf(
											/* translators: %s: comma-separated zone ids. */
											__(
												'This rule still works, but it points at zones that no longer exist (%s) — worth tidying.',
												'wpactpro-shipping-rate-builder'
											),
											row.zone_problem.zones.join( ', ' )
										) }
								</div>
							) }
							{ row.unreachable && (
								<div className="wpsr-rwarn">
									{ sprintf(
										/* translators: %s: the title of the rule above that always matches first. */
										__(
											'This rule never applies: “%s” is above it and matches every cart, so it always wins first.',
											'wpactpro-shipping-rate-builder'
										),
										row.unreachable
									) }
								</div>
							) }
						</div>
						<div className="wpsr-rzone">{ zoneLabel( row.document, meta ) }</div>
						<div className="wpsr-rrate">{ rateSummary( row.document, meta ) }</div>
						<div className="wpsr-rmenu">
							<button
								type="button"
								className="wpsr-kebab"
								aria-label={ __( 'Rule actions', 'wpactpro-shipping-rate-builder' ) }
								onClick={ () =>
									setMenuFor( menuFor === row.id ? null : row.id )
								}
							>
								<EllipsisVertical size={ 16 } />
							</button>
							{ menuFor === row.id && (
								<>
									<div
										className="wpsr-menu-overlay"
										onClick={ () => setMenuFor( null ) }
									/>
									<div className="wpsr-menu" role="menu">
										<button type="button" className="wpsr-menu__item" onClick={ menuAction( () => onEdit( row.id ) ) }>
											{ __( 'Edit', 'wpactpro-shipping-rate-builder' ) }
										</button>
										<button type="button" className="wpsr-menu__item" onClick={ menuAction( () => duplicate( row ) ) } disabled={ row.invalid }>
											{ __( 'Duplicate', 'wpactpro-shipping-rate-builder' ) }
										</button>
										<button type="button" className="wpsr-menu__item" onClick={ menuAction( () => toggle( row ) ) } disabled={ row.invalid }>
											{ row.status === 'active'
												? __( 'Disable', 'wpactpro-shipping-rate-builder' )
												: __( 'Enable', 'wpactpro-shipping-rate-builder' ) }
										</button>
										<button type="button" className="wpsr-menu__item" onClick={ menuAction( () => move( row, -1 ) ) }>
											{ __( 'Move up', 'wpactpro-shipping-rate-builder' ) }
										</button>
										<button type="button" className="wpsr-menu__item" onClick={ menuAction( () => move( row, 1 ) ) }>
											{ __( 'Move down', 'wpactpro-shipping-rate-builder' ) }
										</button>
										<button type="button" className="wpsr-menu__item wpsr-menu__item--danger" onClick={ menuAction( () => remove( row ) ) }>
											{ __( 'Delete', 'wpactpro-shipping-rate-builder' ) }
										</button>
									</div>
								</>
							) }
						</div>
					</div>
				) ) }

				<div className="wpsr-listfoot">
					<Info size={ 13 } />
					{ __( 'Priority = row order — drag rows to reorder.', 'wpactpro-shipping-rate-builder' ) }{ ' ' }
					{ resolutionText }
				</div>
			</div>

			{ pickerOpen && (
				<Modal
					title={ __( 'What should this rule do?', 'wpactpro-shipping-rate-builder' ) }
					onRequestClose={ () => setPickerOpen( false ) }
					style={ { maxWidth: '760px' } }
				>
					<GoalPicker
						onPick={ ( draft ) => {
							setPickerOpen( false );
							onCreate( draft );
						} }
					/>
				</Modal>
			) }
		</>
	);
}
