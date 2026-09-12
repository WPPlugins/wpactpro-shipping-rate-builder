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
export default function ProUpsell( { features, group = 'conditions' } ) {
	/*
	 * Pro adds two kinds of thing and they need different words. "More ways to
	 * target rules" is true of a condition and meaningless about the decisions
	 * log, so each group gets its own strip rather than one list that has to
	 * describe both at once.
	 *
	 * Entries without a group are treated as conditions — the manifest carried
	 * only conditions before this existed.
	 */
	const shown = ( features || [] ).filter(
		( f ) => ( f.group || 'conditions' ) === group
	);

	if ( shown.length === 0 ) {
		return null;
	}

	const copy =
		group === 'workflow'
			? {
					title: __( 'More ways to work with rules', 'wpactpro-shipping-rate-builder' ),
					blurb: __(
						'Understand and test your rules before your customers do, with the Pro add-on.',
						'wpactpro-shipping-rate-builder'
					),
			  }
			: {
					title: __( 'More ways to target rules', 'wpactpro-shipping-rate-builder' ),
					blurb: __(
						'Unlock more condition types with the Pro add-on.',
						'wpactpro-shipping-rate-builder'
					),
			  };

	return (
		<div className="wpsr-proupsell">
			<strong className="wpsr-proupsell__title">
				{ copy.title }
				<span className="wpsr-protag">{ __( 'Pro', 'wpactpro-shipping-rate-builder' ) }</span>
			</strong>
			<div className="wpsr-proupsell__chips">
				{ shown.map( ( f ) => (
					<span
						key={ f.key }
						className="wpsr-proupsell__chip"
						title={ f.description }
					>
						{ f.label }
					</span>
				) ) }
			</div>
			<p className="wpsr-proupsell__copy">{ copy.blurb }</p>
			<div className="wpsr-proupsell__cta">
				<a href={ shown[ 0 ].upgrade_url } target="_blank" rel="noreferrer">
					{ __( 'See what’s in Pro →', 'wpactpro-shipping-rate-builder' ) }
				</a>
			</div>
		</div>
	);
}
