import { __, _n, sprintf } from '@wordpress/i18n';
import { Eye, Lock } from 'lucide-react';
import { evaluateDraft } from '../evaluate';

/**
 * Sticky checkout mock (v2 design): evaluates the rule being edited against
 * the Simulator's test cart and renders it the way a customer would see it.
 */
export default function Preview( { doc, cart, meta } ) {
	const symbol = meta?.currency?.symbol || '$';
	const result = evaluateDraft( doc, cart, meta );
	const matched = result?.state === 'match';

	let note = '';
	if ( result ) {
		if ( result.state === 'inactive' ) {
			note = __( 'Rule is inactive', 'wpactpro-shipping-rate-builder' );
		} else if ( result.state === 'fail' ) {
			const schema = meta?.schemas?.[ result.failed?.type ];
			note = sprintf(
				/* translators: %s: condition label. */
				__( 'No match — failed: %s', 'wpactpro-shipping-rate-builder' ),
				schema?.label || result.failed?.type
			);
		} else if ( ! result.total ) {
			note = __( 'No conditions — applies to every order', 'wpactpro-shipping-rate-builder' );
		} else {
			note = sprintf(
				/* translators: %d: number of conditions. */
				_n( '%d condition matched', '%d conditions matched', result.checked, 'wpactpro-shipping-rate-builder' ),
				result.checked
			);
			if ( result.free ) {
				note += ' · ' + __( 'free threshold met', 'wpactpro-shipping-rate-builder' );
			}
		}
		if ( result.unchecked ) {
			note +=
				' · ' +
				sprintf(
					/* translators: %d: number of conditions. */
					_n( '%d not previewed', '%d not previewed', result.unchecked, 'wpactpro-shipping-rate-builder' ),
					result.unchecked
				);
		}
	}

	/*
	 * A surcharge is not a shipping option — it adds to whichever rate wins — so
	 * previewing it as a selectable method would show the merchant something the
	 * customer will never see, and imply they could pick "Handling" as their
	 * delivery.
	 */
	if ( doc?.behavior?.surcharge ) {
		note = note
			? note + ' · ' + __( 'added to other rates', 'wpactpro-shipping-rate-builder' )
			: __( 'added to other rates', 'wpactpro-shipping-rate-builder' );
	}

	const label =
		doc?.display?.label || doc?.title || __( 'Delivery', 'wpactpro-shipping-rate-builder' );
	const rate = ! result
		? ''
		: matched
			? result.free
				? __( 'Free', 'wpactpro-shipping-rate-builder' )
				: result.rateLabel
			: '—';
	const hideOthers = matched && !! doc?.behavior?.hide_others;

	return (
		<div className="wpsr-side">
			<div className="wpsr-preview">
				<div className="wpsr-preview__head">
					<Eye size={ 17 } />
					<span className="wpsr-preview__title">
						{ __( 'Live preview', 'wpactpro-shipping-rate-builder' ) }
					</span>
					<span className="wpsr-preview__chip">
						{ __( 'Checkout', 'wpactpro-shipping-rate-builder' ) }
					</span>
				</div>
				<div className="wpsr-preview__body">
					<div className="wpsr-preview__overline">
						{ __( 'Shipping method', 'wpactpro-shipping-rate-builder' ) }
					</div>

					{ ! doc && (
						<div className="wpsr-preview__empty">
							{ __( 'Open a rule in the builder to preview it here.', 'wpactpro-shipping-rate-builder' ) }
						</div>
					) }

					{ doc && (
						<div
							className={ `wpsr-preview__method ${ matched ? 'is-match' : 'is-miss' }` }
						>
							<span className="wpsr-preview__radio">
								<span className="wpsr-preview__radio-dot" />
							</span>
							<div className="wpsr-preview__method-main">
								<div className="wpsr-preview__method-row">
									<span>{ label }</span>
									<span className="wpsr-preview__rate">{ rate }</span>
								</div>
								<div
									className={ `wpsr-preview__note ${ matched ? 'is-match' : 'is-miss' }` }
								>
									{ note }
								</div>
							</div>
						</div>
					) }

					{ hideOthers ? (
						<div className="wpsr-preview__hidden-note">
							{ __( 'Other shipping methods are hidden by this rule.', 'wpactpro-shipping-rate-builder' ) }
						</div>
					) : (
						<div className="wpsr-preview__dim">
							<span className="wpsr-preview__radio wpsr-preview__radio--off" />
							<div className="wpsr-preview__method-row">
								<span>{ __( 'Other shipping methods', 'wpactpro-shipping-rate-builder' ) }</span>
								<span>…</span>
							</div>
						</div>
					) }

					<div className="wpsr-preview__subtotal">
						<span>{ __( 'Cart subtotal', 'wpactpro-shipping-rate-builder' ) }</span>
						<span className="wpsr-preview__subtotal-val">
							{ symbol }
							{ Number( cart?.subtotal || 0 ).toFixed( 2 ) }
						</span>
					</div>
					<div className="wpsr-preview__placeorder" aria-hidden="true">
						<Lock size={ 16 } />
						{ __( 'Place order', 'wpactpro-shipping-rate-builder' ) }
					</div>
				</div>
			</div>
			<div className="wpsr-preview__footnote">
				{ __( 'Preview evaluates the rule being edited against the Simulator’s test cart.', 'wpactpro-shipping-rate-builder' ) }
			</div>
		</div>
	);
}
