import { __, _n, sprintf } from '@wordpress/i18n';
import { Card, CardBody, CardHeader } from '@wordpress/components';
import { evaluateDraft } from '../evaluate';

/**
 * Shown beside the rule builder only: evaluates the rule being edited, as it
 * is typed, against the Simulator's test cart, and says what the customer
 * would see at checkout. The Simulator tab runs saved rules on the server;
 * this panel answers the quicker question of whether the draft would match.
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
	// Same order as the block checkout: delivery time, then description.
	const details = [ doc?.display?.delivery_time, doc?.display?.description ].filter( Boolean );
	const rate = ! result
		? ''
		: matched
			? result.free
				? __( 'Free', 'wpactpro-shipping-rate-builder' )
				: result.rateLabel
			: '—';
	const hideOthers = matched && !! doc?.behavior?.hide_others;

	return (
		<Card className="wpsr-preview" size="small">
			<CardHeader>
				<h3 className="wpsr-heading">{ __( 'Checkout preview', 'wpactpro-shipping-rate-builder' ) }</h3>
			</CardHeader>
			<CardBody>
				{ ! doc && (
					<p>{ __( 'Open a rule to preview it here.', 'wpactpro-shipping-rate-builder' ) }</p>
				) }
				{ doc && (
					<>
						<table className="wpsr-preview__table">
							<tbody>
								<tr className={ matched ? 'is-match' : 'is-miss' }>
									<th scope="row">
										{ label }
										{ details.length > 0 && (
											<span className="wpsr-preview__details">
												{ details.map( ( line, i ) => (
													<small key={ i }>{ line }</small>
												) ) }
											</span>
										) }
									</th>
									<td>{ rate }</td>
								</tr>
								<tr>
									<th scope="row" colSpan={ 2 } className="wpsr-preview__others">
										{ hideOthers
											? __( 'Other shipping methods are hidden by this rule.', 'wpactpro-shipping-rate-builder' )
											: __( 'Other shipping methods are shown as usual.', 'wpactpro-shipping-rate-builder' ) }
									</th>
								</tr>
								<tr>
									<th scope="row">{ __( 'Cart subtotal', 'wpactpro-shipping-rate-builder' ) }</th>
									<td className="wpsr-preview__subtotal">
										{ symbol }
										{ Number( cart?.subtotal || 0 ).toFixed( 2 ) }
									</td>
								</tr>
							</tbody>
						</table>
						<p className={ `wpsr-preview__note ${ matched ? 'is-match' : 'is-miss' }` }>{ note }</p>
					</>
				) }
				<p className="wpsr-hint">
					{ __( 'Uses the test cart from the Simulator tab. Unsaved changes are included.', 'wpactpro-shipping-rate-builder' ) }
				</p>
			</CardBody>
		</Card>
	);
}
