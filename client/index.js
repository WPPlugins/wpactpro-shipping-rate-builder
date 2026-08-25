import { createRoot } from '@wordpress/element';
import domReady from '@wordpress/dom-ready';
import App from './App';

domReady( () => {
	const node = document.getElementById( 'wpactpro-sr-admin' );
	if ( node ) {
		createRoot( node ).render( <App /> );
	}
} );
