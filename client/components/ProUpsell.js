import { __ } from '@wordpress/i18n';

/**
 * Locked-feature strip shown under the condition list.
 *
 * Renders purely from the server's data-only manifest (`meta.pro_features`).
 * It holds no premium behaviour and disappears entirely once the add-on
 * registers the real condition types — the server already filters out any
 * feature whose key matches a registered type, so once the add-on is
 * installed this array arrives empty and the strip renders nothing. A
 * paying customer must never see a lock on a feature they already own.
 */
export default function ProUpsell( { features } ) {
	if ( ! features || features.length === 0 ) {
		return null;
	}

	return (
		<div className="wpsr-proupsell">
			<strong className="wpsr-proupsell__title">
				{ __( 'More ways to target rules', 'wpactpro-shipping-rate-builder' ) }
				<span className="wpsr-protag">{ __( 'Pro', 'wpactpro-shipping-rate-builder' ) }</span>
			</strong>
			<div className="wpsr-proupsell__chips">
				{ features.map( ( f ) => (
					<span
						key={ f.key }
						className="wpsr-proupsell__chip"
						title={ f.description }
					>
						{ f.label }
					</span>
				) ) }
			</div>
			<p className="wpsr-proupsell__copy">
				{ __( 'Unlock more condition types with the Pro add-on.', 'wpactpro-shipping-rate-builder' ) }
			</p>
			<div className="wpsr-proupsell__cta">
				<a href={ features[ 0 ].upgrade_url } target="_blank" rel="noreferrer">
					{ __( 'See what’s in Pro →', 'wpactpro-shipping-rate-builder' ) }
				</a>
			</div>
		</div>
	);
}
