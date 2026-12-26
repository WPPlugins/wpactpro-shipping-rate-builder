import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { ExternalLink, SnackbarList, TabPanel } from '@wordpress/components';
import Dashboard from './screens/Dashboard';
import Builder from './screens/Builder';
import Settings from './screens/Settings';
import Simulator from './screens/Simulator';
import { bootMeta } from './api';
import './style.scss';

const TABS = () => [
	{ name: 'rules', title: __( 'Rules', 'wpactpro-shipping-rate-builder' ) },
	{ name: 'simulator', title: __( 'Simulator', 'wpactpro-shipping-rate-builder' ) },
	{ name: 'settings', title: __( 'Settings', 'wpactpro-shipping-rate-builder' ) },
];

/**
 * The screen under WooCommerce → Settings → Shipping → Rate builder.
 *
 * WooCommerce already draws the page title and the Shipping section links,
 * so this adds only a heading and WordPress's own TabPanel. The rule builder
 * opens inside the Rules tab, and its draft lives here so it survives a trip
 * to the Simulator and back.
 */
export default function App() {
	const [ snackbars, setSnackbars ] = useState( [] );
	const [ builder, setBuilder ] = useState( { open: false, ruleId: null, doc: null, dirty: false } );
	// The Simulator's test cart doubles as the builder preview's input.
	const [ cart, setCart ] = useState( {
		subtotal: 100,
		weight: 5,
		items: 2,
		category_ids: [],
		tag_ids: [],
		variation_ids: [],
		attribute_term_ids: [],
		product_ids: [],
		shipping_classes: [],
		volume: 0,
		max_dimension: 0,
		missing_dimensions: [],
		// Category id → subtotal, for Category subtotal rules.
		category_subtotals: {},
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
	const meta = bootMeta();
	const docsUrl = window.wpactproSR?.docs || '';
	const supportUrl = window.wpactproSR?.support || '';

	const notify = ( content ) => {
		const id = `${ Date.now() }-${ Math.random() }`;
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

	const openBuilder = ( ruleId, draft ) =>
		setBuilder( { open: true, ruleId: ruleId || null, doc: draft || null, dirty: false } );

	const closeBuilder = () => {
		if (
			builder.dirty &&
			// eslint-disable-next-line no-alert
			! window.confirm( __( 'Discard unsaved changes?', 'wpactpro-shipping-rate-builder' ) )
		) {
			return;
		}
		setBuilder( { open: false, ruleId: null, doc: null, dirty: false } );
	};

	const rulesTab = builder.open ? (
		<Builder
			meta={ meta }
			notify={ notify }
			ruleId={ builder.ruleId }
			doc={ builder.doc }
			cart={ cart }
			setDoc={ ( doc, dirty = true ) =>
				setBuilder( ( b ) => ( {
					...b,
					doc: typeof doc === 'function' ? doc( b.doc ) : doc,
					dirty: dirty ? true : b.dirty,
				} ) )
			}
			onBack={ closeBuilder }
			// Saving keeps the builder open: editing a rule is usually several
			// passes, and being thrown back to the list after each one loses
			// your place.
			onSaved={ ( savedId ) =>
				setBuilder( ( b ) => ( {
					...b,
					ruleId: savedId || b.ruleId,
					dirty: false,
				} ) )
			}
		/>
	) : (
		<Dashboard
			meta={ meta }
			notify={ notify }
			onEdit={ ( ruleId ) => openBuilder( ruleId ) }
			onCreate={ ( draft ) => openBuilder( null, draft ) }
		/>
	);

	return (
		<div className="wpsr-app">
			<h2 className="wpsr-title">{ __( 'Rate builder', 'wpactpro-shipping-rate-builder' ) }</h2>
			<p className="wpsr-intro">
				{ __( 'Build shipping rates from rules: where they apply, when, and what they charge.', 'wpactpro-shipping-rate-builder' ) }
			</p>

			{ /* Rules first: a first visit lands on the sample rule and the goals. */ }
			<TabPanel className="wpsr-tabs" tabs={ TABS() } initialTabName="rules">
				{ ( tab ) => (
					<div className="wpsr-tab">
						{ tab.name === 'rules' && rulesTab }
						{ tab.name === 'simulator' && (
							<Simulator
								meta={ meta }
								cart={ cart }
								setCart={ setCart }
								zoneId={ zoneId }
								setZoneId={ setZoneId }
								draft={ builder.open ? builder.doc : null }
							/>
						) }
						{ tab.name === 'settings' && (
							<Settings
								meta={ meta }
								notify={ notify }
								draft={ builder.open ? builder.doc : null }
							/>
						) }
					</div>
				) }
			</TabPanel>

			{ ( docsUrl || supportUrl ) && (
				<p className="wpsr-help">
					{ __( 'Need help?', 'wpactpro-shipping-rate-builder' ) }{ ' ' }
					{ docsUrl && (
						<ExternalLink href={ docsUrl }>
							{ __( 'Read the documentation', 'wpactpro-shipping-rate-builder' ) }
						</ExternalLink>
					) }
					{ docsUrl && supportUrl && ' · ' }
					{ supportUrl && (
						<ExternalLink href={ supportUrl }>
							{ __( 'Contact support', 'wpactpro-shipping-rate-builder' ) }
						</ExternalLink>
					) }
				</p>
			) }

			<SnackbarList
				className="wpsr-snackbars"
				notices={ snackbars }
				onRemove={ ( id ) =>
					setSnackbars( ( current ) => current.filter( ( s ) => s.id !== id ) )
				}
			/>
		</div>
	);
}
