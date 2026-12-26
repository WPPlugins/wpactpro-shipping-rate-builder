import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import {
	Button,
	Card,
	CardBody,
	CardHeader,
	RadioControl,
	TextControl,
	ToggleControl,
} from '@wordpress/components';
import FieldError from '../components/FieldError';
import { groupsFrom, flattenGroups } from '../conditionGroups';
import * as api from '../api';
import { bootMeta } from '../api';

// Rendered when meta.resolution_modes is absent (older cached boot payload) so
// the settings screen never blanks out instead of showing the two core modes.
const fallbackResolutionModes = () => [
	{
		value: 'show_all',
		label: __( 'Show all matching rates', 'wpactpro-shipping-rate-builder' ),
		desc: __( 'Every rule that matches the cart offers its rate — the customer picks.', 'wpactpro-shipping-rate-builder' ),
	},
	{
		value: 'priority_only',
		label: __( 'Only the highest rule applies', 'wpactpro-shipping-rate-builder' ),
		desc: __( 'Rules are checked top to bottom; the first match sets the rate.', 'wpactpro-shipping-rate-builder' ),
	},
];

/** True when a rule document reads dimensional weight: the condition, or a billable-weight cost. */
const readsDimensionalWeight = ( doc ) =>
	doc?.cost?.type === 'per_billable_weight' ||
	flattenGroups( groupsFrom( doc || {} ) ).some( ( c ) => c.type === 'dimensional_weight' );

export default function Settings( { meta, notify, draft = null } ) {
	const [ settings, setSettings ] = useState( {
		resolution_mode: 'show_all',
		delete_data: false,
		progress_bar: true,
		dim_divisor: 0,
		...( bootMeta().settings || {} ),
	} );
	const [ saving, setSaving ] = useState( false );

	/*
	 * The divisor only matters to the Dimensional weight condition and the
	 * billable-weight cost, so it is only shown when a saved rule or the rule
	 * being edited uses one of them, or a divisor is already set. Everyone else never has to learn
	 * what it is.
	 *
	 * Decided when the screen opens and never withdrawn: deciding from the
	 * live value would remove the field the moment the merchant cleared it to
	 * type a new number.
	 */
	const hasDimensionalWeight =
		!! meta?.schemas?.dimensional_weight || !! meta?.capabilities?.dimensional_cost;
	const [ showDivisor, setShowDivisor ] = useState(
		() => hasDimensionalWeight && ( Number( settings.dim_divisor ) > 0 || readsDimensionalWeight( draft ) )
	);
	useEffect( () => {
		if ( ! hasDimensionalWeight || showDivisor ) {
			return;
		}
		api.getRules()
			.then( ( rows ) => {
				if ( ( rows || [] ).some( ( row ) => readsDimensionalWeight( row.document ) ) ) {
					setShowDivisor( true );
				}
			} )
			.catch( () => {} );
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ hasDimensionalWeight ] );

	const divisor = settings.dim_divisor;
	const divisorError =
		divisor !== '' && divisor !== null && divisor !== undefined && ! ( Number( divisor ) >= 0 )
			? __( 'Enter a number of 0 or more.', 'wpactpro-shipping-rate-builder' )
			: '';

	const save = async () => {
		if ( divisorError ) {
			return;
		}
		setSaving( true );
		try {
			const next = await api.saveSettings( settings );
			setSettings( next );
			// Keep the boot payload in sync so the rules list and Simulator update.
			if ( window.wpactproSR?.meta ) {
				window.wpactproSR.meta.settings = next;
			}
			notify( __( 'Settings saved.', 'wpactpro-shipping-rate-builder' ) );
		} catch ( err ) {
			notify( err?.message || __( 'Settings couldn’t be saved.', 'wpactpro-shipping-rate-builder' ) );
		} finally {
			setSaving( false );
		}
	};

	const resolutionModes =
		Array.isArray( meta?.resolution_modes ) && meta.resolution_modes.length > 0
			? meta.resolution_modes
			: fallbackResolutionModes();
	const selectedMode = resolutionModes.find( ( mode ) => mode.value === settings.resolution_mode );

	return (
		<div className="wpsr-settings">
			<Card className="wpsr-card">
				<CardHeader>
					<h3 className="wpsr-heading">{ __( 'When several rules match', 'wpactpro-shipping-rate-builder' ) }</h3>
				</CardHeader>
				<CardBody>
					<RadioControl
						label={ __( 'When several rules match', 'wpactpro-shipping-rate-builder' ) }
						hideLabelFromVision
						help={ selectedMode?.desc }
						selected={ settings.resolution_mode }
						options={ resolutionModes.map( ( mode ) => ( { value: mode.value, label: mode.label } ) ) }
						onChange={ ( resolution_mode ) => setSettings( ( s ) => ( { ...s, resolution_mode } ) ) }
					/>
				</CardBody>
			</Card>

			<Card className="wpsr-card">
				<CardHeader>
					<h3 className="wpsr-heading">{ __( 'Cart and checkout', 'wpactpro-shipping-rate-builder' ) }</h3>
				</CardHeader>
				<CardBody>
					<ToggleControl
						__nextHasNoMarginBottom
						label={ __( 'Show a free shipping progress bar', 'wpactpro-shipping-rate-builder' ) }
						help={ __( 'On the cart and checkout, when an active rule offers free shipping over an amount.', 'wpactpro-shipping-rate-builder' ) }
						checked={ !! settings.progress_bar }
						onChange={ ( progress_bar ) => setSettings( ( s ) => ( { ...s, progress_bar } ) ) }
					/>
				</CardBody>
			</Card>

			{ showDivisor && (
				<Card className="wpsr-card">
					<CardHeader>
						<h3 className="wpsr-heading">{ __( 'Dimensional weight', 'wpactpro-shipping-rate-builder' ) }</h3>
					</CardHeader>
					<CardBody>
						<div className="wpsr-field-row wpsr-field-row--narrow">
							<TextControl
								__next40pxDefaultSize
								__nextHasNoMarginBottom
								type="number"
								min={ 0 }
								step="any"
								label={ __( 'Divisor', 'wpactpro-shipping-rate-builder' ) }
								placeholder={ __( 'e.g. 5000', 'wpactpro-shipping-rate-builder' ) }
								value={ settings.dim_divisor || '' }
								aria-invalid={ !! divisorError || undefined }
								onChange={ ( dim_divisor ) => setSettings( ( s ) => ( { ...s, dim_divisor } ) ) }
							/>
						</div>
						<FieldError>{ divisorError }</FieldError>
						<p className="wpsr-hint">
							{ __(
								'Used by the Dimensional weight condition and by billable weight pricing, which charge large, light parcels by their size. Copy this number from your courier’s rates — it is usually 5000 when you measure in cm and kg. Rules that use either don’t apply until it is set.',
								'wpactpro-shipping-rate-builder'
							) }
						</p>
					</CardBody>
				</Card>
			) }

			<Card className="wpsr-card">
				<CardHeader>
					<h3 className="wpsr-heading">{ __( 'Uninstalling', 'wpactpro-shipping-rate-builder' ) }</h3>
				</CardHeader>
				<CardBody>
					<ToggleControl
						__nextHasNoMarginBottom
						label={ __( 'Remove all plugin data when the plugin is deleted', 'wpactpro-shipping-rate-builder' ) }
						help={ __( 'Off by default so your rules survive reinstalls.', 'wpactpro-shipping-rate-builder' ) }
						checked={ !! settings.delete_data }
						onChange={ ( delete_data ) => setSettings( ( s ) => ( { ...s, delete_data } ) ) }
					/>
				</CardBody>
			</Card>

			<div className="wpsr-toolbar wpsr-toolbar--end">
				<Button
					__next40pxDefaultSize
					variant="primary"
					onClick={ save }
					isBusy={ saving }
					disabled={ saving || !! divisorError }
				>
					{ saving ? __( 'Saving…', 'wpactpro-shipping-rate-builder' ) : __( 'Save settings', 'wpactpro-shipping-rate-builder' ) }
				</Button>
			</div>
		</div>
	);
}
