import { createRoot } from '@wordpress/element';
import domReady from '@wordpress/dom-ready';
import App from './App';

domReady( () => {
	const node = document.getElementById( 'wpactpro-sr-admin' );
	if ( node ) {
		// The app mounts inside WooCommerce's settings <form>, which posts
		// to WooCommerce's own save handler. The app saves over REST and the
		// tab has no other fields, so that form must never submit — pressing
		// Enter in a field would otherwise reload the page.
		node.closest( 'form' )?.addEventListener( 'submit', ( event ) =>
			event.preventDefault()
		);
		createRoot( node ).render( <App /> );
	}
} );
