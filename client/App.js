import { useCallback, useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { SnackbarList } from '@wordpress/components';
import {
	BookOpen,
	Check,
	FlaskConical,
	ListChecks,
	Route,
	Save,
	Settings2,
} from 'lucide-react';
import Dashboard from './screens/Dashboard';
import Builder from './screens/Builder';
import Settings from './screens/Settings';
import Simulator from './screens/Simulator';
import Preview from './components/Preview';
import { bootMeta } from './api';
import './style.scss';

const TABS = [
	{ name: 'settings', icon: Settings2, title: () => __( 'Settings', 'wpactpro-shipping-rate-builder' ) },
	{ name: 'rules', icon: ListChecks, title: () => __( 'Rules', 'wpactpro-shipping-rate-builder' ) },
	{ name: 'simulator', icon: FlaskConical, title: () => __( 'Simulator', 'wpactpro-shipping-rate-builder' ) },
];

export default function App() {
	const [ screen, setScreen ] = useState( 'settings' );
	const [ snackbars, setSnackbars ] = useState( [] );
	// The builder draft lives here so it survives tab switches and feeds the
	// live preview column.
	const [ builder, setBuilder ] = useState( { ruleId: null, doc: null, dirty: false } );
	// The Simulator's test cart doubles as the preview's evaluation input.
	const [ cart, setCart ] = useState( {
		subtotal: 100,
		weight: 5,
		items: 2,
		category_ids: [],
		product_ids: [],
		shipping_classes: [],
		volume: 0,
		max_dimension: 0,
		missing_dimensions: [],
		postcode: '',
		// Postcode matching is country-specific, and live checkout always has a
		// country from the package. Seeding the store's own country keeps the
		// Simulator's answer identical to checkout's for the common case; the
		// Simulator offers a picker to change it.
		city: '',
		country: bootMeta()?.base_country || '',
		// 0 is a guest, which is what a specific-customer rule must not match.
		customer_id: 0,
	} );
	const [ zoneId, setZoneId ] = useState( 0 );
	// The active screen registers { saving, onSave } for the header button.
	const [ saveInfo, setSaveInfo ] = useState( null );
	const [ savedFlash, setSavedFlash ] = useState( false );
	const meta = bootMeta();
	const version = window.wpactproSR?.version || '';

	const notify = ( content ) => {
		const id = Date.now().toString();
		setSnackbars( ( current ) => [ ...current, { id, content } ] );
		setTimeout(
			() => setSnackbars( ( current ) => current.filter( ( s ) => s.id !== id ) ),
			4000
		);
	};

	useEffect( () => {
		const guard = ( event ) => {
			if ( builder.dirty ) {
				event.preventDefault();
				event.returnValue = '';
			}
		};
		window.addEventListener( 'beforeunload', guard );
		return () => window.removeEventListener( 'beforeunload', guard );
	}, [ builder.dirty ] );

	const registerSave = useCallback( ( info ) => setSaveInfo( info ), [] );

	const openBuilder = ( ruleId, draft ) => {
		setBuilder( { ruleId: ruleId || null, doc: draft || null, dirty: false } );
		setScreen( 'builder' );
	};

	const closeBuilder = () => {
		if (
			builder.dirty &&
			// eslint-disable-next-line no-alert
			! window.confirm( __( 'Discard unsaved changes?', 'wpactpro-shipping-rate-builder' ) )
		) {
			return false;
		}
		setBuilder( { ruleId: null, doc: null, dirty: false } );
		setScreen( 'rules' );
		return true;
	};

	const openTab = ( name ) => {
		// The builder lives inside the Rules tab; leaving it guards the draft.
		if ( screen === 'builder' ) {
			if ( name === 'rules' ) {
				closeBuilder();
				return;
			}
			if ( builder.dirty ) {
				setScreen( name );
				return; // Keep the draft — the user can come back via Rules.
			}
		}
		setScreen( name );
	};

	const headerSave = async () => {
		if ( ! saveInfo || saveInfo.saving ) {
			return;
		}
		const ok = await saveInfo.onSave();
		if ( ok !== false ) {
			setSavedFlash( true );
			setTimeout( () => setSavedFlash( false ), 2200 );
		}
	};

	return (
		<div className="wpsr-app">
			<div className="wpsr-header">
				<div className="wpsr-logo">
					<Route size={ 24 } />
				</div>
				<div className="wpsr-htext">
					<div className="wpsr-title-row">
						<h1>{ __( 'Shipping Rate Builder', 'wpactpro-shipping-rate-builder' ) }</h1>
						{ version && <span className="wpsr-badge-ver">v{ version }</span> }
					</div>
					<div className="wpsr-subtitle">
						{ __( 'Table rate, conditional and weight based shipping rules — with a live checkout preview and a rate simulator.', 'wpactpro-shipping-rate-builder' ) }
					</div>
				</div>
				<div className="wpsr-header-actions">
					<a className="wpsr-doc-link" href="https://wpactpro.com/" target="_blank" rel="noreferrer">
						<BookOpen size={ 16 } />
						{ __( 'Documentation', 'wpactpro-shipping-rate-builder' ) }
					</a>
					{ saveInfo && (
						<button
							type="button"
							className={ `wpsr-save-btn ${ savedFlash ? 'is-saved' : '' }` }
							onClick={ headerSave }
							disabled={ saveInfo.saving }
						>
							{ saveInfo.saving && <span className="wpsr-spin" /> }
							{ ! saveInfo.saving && ( savedFlash ? <Check size={ 16 } /> : <Save size={ 16 } /> ) }
							{ saveInfo.saving
								? __( 'Saving…', 'wpactpro-shipping-rate-builder' )
								: savedFlash
									? __( 'Saved', 'wpactpro-shipping-rate-builder' )
									: __( 'Save changes', 'wpactpro-shipping-rate-builder' ) }
						</button>
					) }
				</div>
			</div>

			<div className="wpsr-tabs" role="tablist">
				{ TABS.map( ( tab ) => {
					const Icon = tab.icon;
					const activeTab = screen === 'builder' ? 'rules' : screen;
					return (
						<button
							key={ tab.name }
							type="button"
							role="tab"
							aria-selected={ activeTab === tab.name }
							className={ `wpsr-tab ${ activeTab === tab.name ? 'is-active' : '' }` }
							onClick={ () => openTab( tab.name ) }
						>
							<Icon size={ 16 } />
							{ tab.title() }
						</button>
					);
				} ) }
			</div>

			<div className="wpsr-layout">
				<div className="wpsr-main">
					{ screen === 'rules' && (
						<Dashboard
							meta={ meta }
							notify={ notify }
							onEdit={ ( ruleId ) => openBuilder( ruleId ) }
							onCreate={ ( draft ) => openBuilder( null, draft ) }
						/>
					) }
					{ screen === 'builder' && (
						<Builder
							meta={ meta }
							notify={ notify }
							ruleId={ builder.ruleId }
							doc={ builder.doc }
							setDoc={ ( doc, dirty = true ) =>
								setBuilder( ( b ) => ( {
									...b,
									doc: typeof doc === 'function' ? doc( b.doc ) : doc,
									dirty: dirty ? true : b.dirty,
								} ) )
							}
							registerSave={ registerSave }
							onBack={ closeBuilder }
							// Saving keeps the builder open: editing a rule is
							// usually several passes, and being thrown back to
							// the list after each one loses your place.
							onSaved={ ( savedId ) =>
								setBuilder( ( b ) => ( {
									...b,
									ruleId: savedId || b.ruleId,
									dirty: false,
								} ) )
							}
						/>
					) }
					{ screen === 'simulator' && (
						<Simulator
							meta={ meta }
							cart={ cart }
							setCart={ setCart }
							zoneId={ zoneId }
							setZoneId={ setZoneId }
							draft={ builder.doc }
						/>
					) }
					{ screen === 'settings' && (
						<Settings meta={ meta } notify={ notify } registerSave={ registerSave } />
					) }
				</div>

				<Preview doc={ builder.doc } cart={ cart } meta={ meta } />
			</div>

			<SnackbarList
				notices={ snackbars }
				onRemove={ ( id ) =>
					setSnackbars( ( current ) => current.filter( ( s ) => s.id !== id ) )
				}
			/>
		</div>
	);
}
