import apiFetch from '@wordpress/api-fetch';

/**
 * REST access. Paths carry the full namespace: WordPress core registers its
 * own root-URL middleware AFTER ours would run, and root middlewares do not
 * consume `path` — the last one wins. Never register a competing root
 * middleware; prefix paths instead.
 */
const NS = '/wpactpro-shipping-rate-builder/v1';

const boot = window.wpactproSR || { root: '', nonce: '', meta: {} };

// In wp-admin core already provides a nonce middleware; this is a fallback for
// contexts where the boot payload exists but core's inline setup doesn't.
if ( boot.nonce ) {
	apiFetch.use( apiFetch.createNonceMiddleware( boot.nonce ) );
}

export const bootMeta = () => boot.meta || {};

export const getRules = () => apiFetch( { path: `${ NS }/rules` } );
export const getRule = ( id ) => apiFetch( { path: `${ NS }/rules/${ id }` } );
export const createRule = ( doc ) =>
	apiFetch( { path: `${ NS }/rules`, method: 'POST', data: doc } );
export const updateRule = ( id, doc ) =>
	apiFetch( { path: `${ NS }/rules/${ id }`, method: 'PUT', data: doc } );
export const deleteRule = ( id ) =>
	apiFetch( { path: `${ NS }/rules/${ id }`, method: 'DELETE' } );
export const setRuleStatus = ( id, status ) =>
	apiFetch( { path: `${ NS }/rules/${ id }/status`, method: 'POST', data: { status } } );
export const duplicateRule = ( id ) =>
	apiFetch( { path: `${ NS }/rules/${ id }/duplicate`, method: 'POST' } );
export const reorderRules = ( ids ) =>
	apiFetch( { path: `${ NS }/rules/reorder`, method: 'POST', data: { ids } } );
export const lookup = ( kind, search = '', page = 1 ) =>
	apiFetch( {
		path: `${ NS }/lookup?kind=${ encodeURIComponent( kind ) }&search=${ encodeURIComponent( search ) }&page=${ page }`,
	} );
export const resolveLookup = ( kind, values ) =>
	apiFetch( {
		path: `${ NS }/lookup?kind=${ encodeURIComponent( kind ) }&include=${ encodeURIComponent( values.join( ',' ) ) }`,
	} );
export const saveSettings = ( settings ) =>
	apiFetch( { path: `${ NS }/settings`, method: 'PUT', data: settings } );
export const simulate = ( cart, zoneId ) =>
	apiFetch( {
		path: `${ NS }/simulate`,
		method: 'POST',
		data: { cart, zone_id: zoneId },
	} );
