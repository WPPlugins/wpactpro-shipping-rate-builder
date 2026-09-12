import { useEffect, useRef, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import Toggle from '../components/Toggle';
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

export default function Settings( { meta, notify, registerSave } ) {
	const [ settings, setSettings ] = useState( {
		resolution_mode: 'show_all',
		delete_data: false,
		progress_bar: true,
		dim_divisor: 0,
		...( bootMeta().settings || {} ),
	} );
	const [ saving, setSaving ] = useState( false );
	const saveRef = useRef();

	const save = async () => {
		setSaving( true );
		try {
			const next = await api.saveSettings( settings );
			setSettings( next );
			// Keep the boot payload in sync so the dashboard banner updates.
			if ( window.wpactproSR?.meta ) {
				window.wpactproSR.meta.settings = next;
			}
			notify( __( 'Settings saved.', 'wpactpro-shipping-rate-builder' ) );
			return true;
		} catch ( err ) {
			notify( err?.message || __( 'Settings couldn’t be saved.', 'wpactpro-shipping-rate-builder' ) );
			return false;
		} finally {
			setSaving( false );
		}
	};
	saveRef.current = save;

	const resolutionModes =
		Array.isArray( meta?.resolution_modes ) && meta.resolution_modes.length > 0
			? meta.resolution_modes
			: fallbackResolutionModes();

	useEffect( () => {
		registerSave( { saving, onSave: () => saveRef.current() } );
		return () => registerSave( null );
	}, [ saving, registerSave ] );

	return (
		<>
			<div className="wpsr-card">
				<div className="wpsr-card__title" style={ { marginBottom: '10px' } }>
					{ __( 'Rule evaluation', 'wpactpro-shipping-rate-builder' ) }
				</div>
				{ resolutionModes.map( ( mode ) => {
					const selected = settings.resolution_mode === mode.value;
					return (
						<label key={ mode.value } className="wpsr-choicerow">
							<input
								type="radio"
								name="wpsr-resolution"
								checked={ selected }
								onChange={ () =>
									setSettings( ( s ) => ( { ...s, resolution_mode: mode.value } ) )
								}
							/>
							<span className="wpsr-choicerow__text">
								<span className="wpsr-choicerow__label">{ mode.label }</span>
								<span className="wpsr-choicerow__desc">{ mode.desc }</span>
							</span>
						</label>
					);
				} ) }
			</div>

			<div className="wpsr-card wpsr-togglecard">
				<div className="wpsr-togglecard__text">
					<div className="wpsr-card__title">
						{ __( 'Free-shipping progress bar', 'wpactpro-shipping-rate-builder' ) }
					</div>
					<div className="wpsr-card__desc">
						{ __( 'Show a progress bar on cart and checkout when an active rule offers free shipping over an amount.', 'wpactpro-shipping-rate-builder' ) }
					</div>
				</div>
				<Toggle
					checked={ !! settings.progress_bar }
					onChange={ ( progress_bar ) => setSettings( ( s ) => ( { ...s, progress_bar } ) ) }
					label={ __( 'Free-shipping progress bar', 'wpactpro-shipping-rate-builder' ) }
				/>
			</div>

			<div className="wpsr-card">
				<div className="wpsr-card__title" style={ { marginBottom: '14px' } }>
					{ __( 'Units', 'wpactpro-shipping-rate-builder' ) }
				</div>
				<div className="wpsr-units">
					<div>
						<div className="wpsr-field-label">{ __( 'Weight unit', 'wpactpro-shipping-rate-builder' ) }</div>
						<div className="wpsr-units__value">
							{ meta?.weight_unit || 'kg' }{ ' ' }
							<span>{ __( '(from WooCommerce settings)', 'wpactpro-shipping-rate-builder' ) }</span>
						</div>
					</div>
					<div>
						<div className="wpsr-field-label">{ __( 'Currency', 'wpactpro-shipping-rate-builder' ) }</div>
						<div className="wpsr-units__value">
							{ meta?.currency?.code || 'USD' } ({ meta?.currency?.symbol || '$' }){ ' ' }
							<span>{ __( '(from WooCommerce settings)', 'wpactpro-shipping-rate-builder' ) }</span>
						</div>
					</div>
				</div>
				<div className="wpsr-fld">
					<span>
						{ __( 'Dimensional weight divisor', 'wpactpro-shipping-rate-builder' ) }
					</span>
					<input
						type="number"
						className="wpsr-input wpsr-input--num"
						value={ settings.dim_divisor || '' }
						placeholder={ __( 'e.g. 5000', 'wpactpro-shipping-rate-builder' ) }
						onChange={ ( e ) =>
							setSettings( ( s ) => ( { ...s, dim_divisor: e.target.value } ) )
						}
					/>
					<span className="wpsr-card__desc">
						{ __(
							'From your courier contract — 5000 for cm/kg, 139 for in/lb. Leave blank if you do not price by dimensional weight.',
							'wpactpro-shipping-rate-builder'
						) }
						{ ' ' }
						{ __(
							'Changing this changes what your existing dimensional weight rules match — carts that fired before may stop, and carts that never fired before may start.',
							'wpactpro-shipping-rate-builder'
						) }
					</span>
				</div>
			</div>

			<div className="wpsr-card wpsr-togglecard">
				<div className="wpsr-togglecard__text">
					<div className="wpsr-card__title">
						{ __( 'Remove all plugin data when the plugin is deleted', 'wpactpro-shipping-rate-builder' ) }
					</div>
					<div className="wpsr-card__desc">
						{ __( 'Off by default so your rules survive reinstalls.', 'wpactpro-shipping-rate-builder' ) }
					</div>
				</div>
				<Toggle
					checked={ !! settings.delete_data }
					onChange={ ( delete_data ) => setSettings( ( s ) => ( { ...s, delete_data } ) ) }
					label={ __( 'Remove all plugin data when the plugin is deleted', 'wpactpro-shipping-rate-builder' ) }
				/>
			</div>
		</>
	);
}
