/**
 * Normalises a rule document's conditions into groups.
 *
 * The JS mirror of Domain\ConditionGroups. The two must agree: this drives the
 * live preview and the plain-language sentence, while the PHP side drives
 * checkout. If they disagree, the builder tells a merchant one thing and the
 * cart does another.
 *
 * @param {Object} doc A rule document, v1 or v2.
 * @return {Array<{conditions: Array}>} Always at least one group.
 */
export function groupsFrom( doc ) {
	const source = doc || {};
	let groups = [];

	const raw = source.condition_groups;
	const list = Array.isArray( raw )
		? raw
		: ( raw && typeof raw === 'object' ? Object.values( raw ) : null );

	if ( list ) {
		groups = list.map( ( g ) => ( {
			conditions: Array.isArray( g?.conditions ) ? g.conditions : [],
		} ) );
	} else if ( Array.isArray( source.conditions ) ) {
		groups = [ { conditions: source.conditions } ];
	}

	// A rule with no conditions matches every cart. Zero groups under
	// "true if any group matches" would invert that.
	return groups.length > 0 ? groups : [ { conditions: [] } ];
}

/**
 * The groups that actually decide the outcome.
 *
 * Mirrors Domain\RuleDocumentSanitizer::drop_vacuous_groups(). An empty group
 * matches every cart, so on its own it is a legitimate "no conditions" rule —
 * but beside a populated group it is almost certainly a half-built one, and
 * the server drops it at save. Evaluation and the sentence must therefore
 * ignore it too, or the builder promises an outcome the saved rule will not
 * deliver.
 *
 * @param {Array<{conditions: Array}>} groups
 * @return {Array<{conditions: Array}>} Always at least one group.
 */
export function effectiveGroups( groups ) {
	const list = groups || [];
	const populated = list.filter( ( g ) => ( g?.conditions || [] ).length > 0 );

	return populated.length > 0 ? populated : [ { conditions: [] } ];
}

/**
 * @param {Array<{conditions: Array}>} groups
 * @return {Array} Every condition across every group, in order.
 */
export function flattenGroups( groups ) {
	return ( groups || [] ).reduce(
		( all, g ) => all.concat( Array.isArray( g?.conditions ) ? g.conditions : [] ),
		[]
	);
}
