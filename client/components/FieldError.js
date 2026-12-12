/**
 * A field's validation message, under the field it belongs to.
 *
 * WordPress components have no error state of their own, so this is set like
 * their help text, in WordPress's alert colour.
 * role="alert" announces the message when it appears.
 */
export default function FieldError( { children } ) {
	if ( ! children ) {
		return null;
	}
	return (
		<p className="wpsr-hint wpsr-field-error" role="alert">
			{ children }
		</p>
	);
}
