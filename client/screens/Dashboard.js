import { useEffect, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import {
	Button,
	Card,
	CardBody,
	DropdownMenu,
	FormToggle,
	MenuGroup,
	MenuItem,
	Modal,
	SearchControl,
	SelectControl,
	Spinner,
} from '@wordpress/components';
import { Icon, dragHandle, moreVertical, plus } from '@wordpress/icons';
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

/*
 * The rule's own status. The table's status column only stores active or
 * inactive — a shadow rule is stored as active — so the document is the source
 * of truth, with the column as the fallback for a rule that can't be read.
 */
const statusOf = ( row ) => row.document?.status || row.status;

export default function Dashboard( { meta, notify, onEdit, onCreate } ) {
	const [ rows, setRows ] = useState( null );
	const [ search, setSearch ] = useState( '' );
	const [ statusFilter, setStatusFilter ] = useState( 'all' );
	const [ pickerOpen, setPickerOpen ] = useState( false );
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
		if ( statusFilter !== 'all' && statusOf( row ) !== statusFilter ) {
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
		try {
			await api.setRuleStatus( row.id, statusOf( row ) === 'active' ? 'inactive' : 'active' );
		} catch ( err ) {
			notify( err?.message || __( 'The rule couldn’t be updated.', 'wpactpro-shipping-rate-builder' ) );
		}
		await load();
	};

	const remove = async ( row ) => {
		// eslint-disable-next-line no-alert
		if ( ! window.confirm( sprintf( /* translators: %s: rule name. */ __( 'Delete “%s”? This can’t be undone.', 'wpactpro-shipping-rate-builder' ), row.document?.title || row.id ) ) ) {
			return;
		}
		try {
			await api.deleteRule( row.id );
			notify( __( 'Rule deleted.', 'wpactpro-shipping-rate-builder' ) );
		} catch ( err ) {
			notify( err?.message || __( 'The rule couldn’t be deleted.', 'wpactpro-shipping-rate-builder' ) );
		}
		await load();
	};

	const duplicate = async ( row ) => {
		try {
			await api.duplicateRule( row.id );
			notify( __( 'Rule duplicated (inactive until you enable it).', 'wpactpro-shipping-rate-builder' ) );
		} catch ( err ) {
			notify( err?.message || __( 'The rule couldn’t be duplicated.', 'wpactpro-shipping-rate-builder' ) );
		}
		await load();
	};

	const resolutionText =
		meta?.settings?.resolution_mode === 'priority_only'
			? __( 'First matching rule wins.', 'wpactpro-shipping-rate-builder' )
			: __( 'Every matching rule offers its rate — the customer picks.', 'wpactpro-shipping-rate-builder' );

	if ( rows === null ) {
		return (
			<div className="wpsr-loading" aria-busy="true">
				<Spinner />
				{ __( 'Loading rules…', 'wpactpro-shipping-rate-builder' ) }
			</div>
		);
	}

	if ( rows.length === 0 ) {
		return (
			<Card className="wpsr-card">
				<CardBody>
					<h3 className="wpsr-heading">
						{ __( 'Create your first rule', 'wpactpro-shipping-rate-builder' ) }
					</h3>
					<p>
						{ __( 'Pick a goal — we’ll pre-fill a working rule you can adjust.', 'wpactpro-shipping-rate-builder' ) }
					</p>
					<GoalPicker onPick={ onCreate } />
				</CardBody>
			</Card>
		);
	}

	const warningsFor = ( row ) => {
		/*
		 * Three zone messages, not one, because the fixes have nothing in
		 * common: choose some zones, re-point at a live one, or tidy a stale
		 * reference on a rule that still works. A single "zone problem" would
		 * make the merchant open the rule to find out which.
		 */
		const list = [];
		if ( row.zone_problem?.kind === 'no_zones' ) {
			list.push( __( 'This rule never applies: it is limited to selected zones, but no zones are selected.', 'wpactpro-shipping-rate-builder' ) );
		}
		if ( row.zone_problem?.kind === 'all_missing' ) {
			list.push(
				sprintf(
					/* translators: %s: comma-separated zone ids. */
					__( 'This rule never applies: the zones it targets no longer exist (%s). They were probably deleted in WooCommerce → Settings → Shipping.', 'wpactpro-shipping-rate-builder' ),
					row.zone_problem.zones.join( ', ' )
				)
			);
		}
		if ( row.zone_problem?.kind === 'some_missing' ) {
			list.push(
				sprintf(
					/* translators: %s: comma-separated zone ids. */
					__( 'This rule still works, but it points at zones that no longer exist (%s) — worth tidying.', 'wpactpro-shipping-rate-builder' ),
					row.zone_problem.zones.join( ', ' )
				)
			);
		}
		/*
		 * Names the rule doing the shadowing rather than saying only that
		 * something does: "which one?" is always the merchant's next question,
		 * and the fix — reorder, or narrow the rule above — depends entirely
		 * on the answer.
		 */
		if ( row.unreachable ) {
			list.push(
				sprintf(
					/* translators: %s: the title of the rule above that always matches first. */
					__( 'This rule never applies: “%s” is above it and matches every cart, so it always wins first.', 'wpactpro-shipping-rate-builder' ),
					row.unreachable
				)
			);
		}
		return list;
	};

	const statesFor = ( row ) => {
		const states = [];
		if ( statusOf( row ) === 'shadow' ) {
			states.push( __( 'Shadow', 'wpactpro-shipping-rate-builder' ) );
		}
		if ( statusOf( row ) === 'inactive' ) {
			states.push( __( 'Inactive', 'wpactpro-shipping-rate-builder' ) );
		}
		if ( row.invalid ) {
			states.push( __( 'Needs attention', 'wpactpro-shipping-rate-builder' ) );
		}
		if ( row.needs_review ) {
			states.push( __( 'Needs review', 'wpactpro-shipping-rate-builder' ) );
		}
		if ( row.unreachable ) {
			states.push( __( 'Never applies', 'wpactpro-shipping-rate-builder' ) );
		}
		if ( row.zone_problem?.kind === 'no_zones' || row.zone_problem?.kind === 'all_missing' ) {
			states.push( __( 'No live zone', 'wpactpro-shipping-rate-builder' ) );
		}
		return states;
	};

	return (
		<>
			<div className="wpsr-listbar">
				<div className="wpsr-listbar__search">
					<SearchControl
						__nextHasNoMarginBottom
						label={ __( 'Search rules', 'wpactpro-shipping-rate-builder' ) }
						placeholder={ __( 'Search rules…', 'wpactpro-shipping-rate-builder' ) }
						value={ search }
						onChange={ setSearch }
					/>
				</div>
				<SelectControl
					__next40pxDefaultSize
					__nextHasNoMarginBottom
					label={ __( 'Status', 'wpactpro-shipping-rate-builder' ) }
					hideLabelFromVision
					value={ statusFilter }
					onChange={ setStatusFilter }
					options={ [
						{ value: 'all', label: __( 'All statuses', 'wpactpro-shipping-rate-builder' ) },
						{ value: 'active', label: __( 'Active', 'wpactpro-shipping-rate-builder' ) },
						{ value: 'inactive', label: __( 'Inactive', 'wpactpro-shipping-rate-builder' ) },
						...( meta?.capabilities?.shadow_mode
							? [ { value: 'shadow', label: __( 'Shadow', 'wpactpro-shipping-rate-builder' ) } ]
							: [] ),
					] }
				/>
				<Button
					__next40pxDefaultSize
					variant="primary"
					icon={ plus }
					onClick={ () => setPickerOpen( true ) }
				>
					{ __( 'Add rule', 'wpactpro-shipping-rate-builder' ) }
				</Button>
			</div>

			<table className="wp-list-table widefat striped wpsr-rules">
				<thead>
					<tr>
						<td className="wpsr-rules__sort">
							<span className="screen-reader-text">{ __( 'Reorder', 'wpactpro-shipping-rate-builder' ) }</span>
						</td>
						<th scope="col" className="wpsr-rules__name">{ __( 'Rule', 'wpactpro-shipping-rate-builder' ) }</th>
						<th scope="col" className="wpsr-rules__zones">{ __( 'Zones', 'wpactpro-shipping-rate-builder' ) }</th>
						<th scope="col" className="wpsr-rules__rate">{ __( 'Rate', 'wpactpro-shipping-rate-builder' ) }</th>
						<th scope="col" className="wpsr-rules__enabled">{ __( 'Enabled', 'wpactpro-shipping-rate-builder' ) }</th>
						<td className="wpsr-rules__actions">
							<span className="screen-reader-text">{ __( 'Actions', 'wpactpro-shipping-rate-builder' ) }</span>
						</td>
					</tr>
				</thead>
				<tbody>
					{ visible.length === 0 && (
						<tr>
							<td colSpan={ 6 }>{ __( 'No rules match your filters.', 'wpactpro-shipping-rate-builder' ) }</td>
						</tr>
					) }
					{ visible.map( ( row ) => {
						const title =
							row.document?.title ||
							sprintf( /* translators: %d: rule id. */ __( 'Rule #%d', 'wpactpro-shipping-rate-builder' ), row.id );
						const warnings = warningsFor( row );
						return (
							<tr
								key={ row.id }
								className={ `${ dragId === row.id ? 'is-dragging' : '' } ${ dropId === row.id && dragId !== row.id ? 'is-drop-target' : '' }` }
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
								<td className="wpsr-rules__sort">
									<span className="wpsr-rules__handle" title={ __( 'Drag to reorder', 'wpactpro-shipping-rate-builder' ) }>
										<Icon icon={ dragHandle } />
									</span>
								</td>
								<td className="wpsr-rules__name">
									{ /* The name opens the rule: it is what a merchant clicks first. */ }
									<Button variant="link" className="wpsr-rule-title" onClick={ () => onEdit( row.id ) }>
										{ title }
									</Button>
									{ /* Rule states read like WordPress's own post states: "Title — Draft". */ }
									{ statesFor( row ).map( ( state ) => (
										<span key={ state }>
											{ ' — ' }
											<span className="post-state">{ state }</span>
										</span>
									) ) }
									<p className="wpsr-rule-summary">
										{ row.document
											? ruleSentence( row.document, meta )
											: __( 'This rule can’t be read. Edit it to fix the configuration.', 'wpactpro-shipping-rate-builder' ) }
									</p>
									{ warnings.map( ( text ) => (
										<p key={ text } className="wpsr-rule-warning">{ text }</p>
									) ) }
								</td>
								<td className="wpsr-rules__zones">{ zoneLabel( row.document, meta ) }</td>
								<td className="wpsr-rules__rate">{ rateSummary( row.document, meta ) }</td>
								<td className="wpsr-rules__enabled">
									{ /*
									  * A shadow rule is neither on nor off: it runs
									  * without charging. A toggle would turn it into
									  * a charging rule in two clicks, so shadow is
									  * changed in the rule itself.
									  */ }
									<FormToggle
										checked={ statusOf( row ) !== 'inactive' }
										disabled={ row.invalid || statusOf( row ) === 'shadow' }
										aria-label={ sprintf(
											/* translators: %s: rule name. */
											__( 'Enable “%s”', 'wpactpro-shipping-rate-builder' ),
											title
										) }
										onChange={ () => toggle( row ) }
									/>
								</td>
								<td className="wpsr-rules__actions">
									<DropdownMenu
										icon={ moreVertical }
										label={ __( 'Rule actions', 'wpactpro-shipping-rate-builder' ) }
									>
										{ ( { onClose } ) => {
											const act = ( fn ) => () => {
												onClose();
												fn();
											};
											return (
												<>
													<MenuGroup>
														<MenuItem onClick={ act( () => onEdit( row.id ) ) }>
															{ __( 'Edit', 'wpactpro-shipping-rate-builder' ) }
														</MenuItem>
														<MenuItem onClick={ act( () => duplicate( row ) ) } disabled={ row.invalid }>
															{ __( 'Duplicate', 'wpactpro-shipping-rate-builder' ) }
														</MenuItem>
														<MenuItem onClick={ act( () => move( row, -1 ) ) }>
															{ __( 'Move up', 'wpactpro-shipping-rate-builder' ) }
														</MenuItem>
														<MenuItem onClick={ act( () => move( row, 1 ) ) }>
															{ __( 'Move down', 'wpactpro-shipping-rate-builder' ) }
														</MenuItem>
													</MenuGroup>
													<MenuGroup>
														<MenuItem isDestructive onClick={ act( () => remove( row ) ) }>
															{ __( 'Delete', 'wpactpro-shipping-rate-builder' ) }
														</MenuItem>
													</MenuGroup>
												</>
											);
										} }
									</DropdownMenu>
								</td>
							</tr>
						);
					} ) }
				</tbody>
			</table>

			<p className="description wpsr-listfoot">
				{ __( 'Rules are checked from top to bottom — drag rows to reorder.', 'wpactpro-shipping-rate-builder' ) }{ ' ' }
				{ resolutionText }
			</p>

			{ pickerOpen && (
				<Modal
					title={ __( 'What should this rule do?', 'wpactpro-shipping-rate-builder' ) }
					onRequestClose={ () => setPickerOpen( false ) }
					size="large"
					className="wpsr-goal-modal"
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
