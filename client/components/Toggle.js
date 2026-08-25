/**
 * Purple pill switch from the v2 design (44×24). Button-based so it stays
 * keyboard- and screen-reader-operable.
 */
export default function Toggle( { checked, onChange, label } ) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={ checked }
			aria-label={ label }
			className={ `wpsr-switch ${ checked ? 'is-on' : '' }` }
			onClick={ () => onChange( ! checked ) }
		>
			<span className="wpsr-switch__knob" />
		</button>
	);
}
