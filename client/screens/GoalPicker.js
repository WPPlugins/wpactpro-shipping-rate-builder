import { __ } from '@wordpress/i18n';

/**
 * Goal-first creation (doc 11): every card returns a prefilled, already-valid
 * draft document. Phase 1: free goals only — no Pro entries anywhere.
 */
const base = {
	title: '',
	status: 'active',
	priority: 10,
	zone_scope: 'all',
	zones: [],
	conditions: [],
	cost: { type: 'flat', amount: 5, free_over: null, tiers: [] },
	display: { label: '', description: '' },
	behavior: { hide_others: false },
};

export function goals() {
	return [
		{
			icon: '🚚',
			title: __( 'Free shipping over an amount', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'Shipping becomes free once the cart total reaches your amount.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Free shipping over 100', 'wpactpro-shipping-rate-builder' ),
				conditions: [ { type: 'cart_subtotal', operator: 'at_least', value: 100 } ],
				cost: { ...base.cost, amount: 0 },
				display: { label: __( 'Free shipping', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '⚖️',
			title: __( 'Rate based on weight', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'Charge per kg — e.g. heavy carts cost more to ship.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Weight-based rate', 'wpactpro-shipping-rate-builder' ),
				conditions: [ { type: 'cart_weight', operator: 'over', value: 10 } ],
				cost: { ...base.cost, type: 'per_weight', amount: 1.5 },
				display: { label: __( 'Standard delivery', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '📊',
			title: __( 'Weight-tiered rates', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'A different price for each weight range (0–5 kg, 5–20 kg, …).', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Weight-tiered rates', 'wpactpro-shipping-rate-builder' ),
				cost: {
					...base.cost,
					amount: 0,
					tiers: [
						{ metric: 'cart_weight', min: 0, max: 5, amount: 4.99, per_unit: false },
						{ metric: 'cart_weight', min: 5, max: 20, amount: 9.99, per_unit: false },
						{ metric: 'cart_weight', min: 20, max: '', amount: 19.99, per_unit: false },
					],
				},
				display: { label: __( 'Standard delivery', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '📦',
			title: __( 'Charge per item', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'A price multiplied by how many items are in the cart.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Per-item rate', 'wpactpro-shipping-rate-builder' ),
				cost: { ...base.cost, type: 'per_item', amount: 2 },
				display: { label: __( 'Delivery', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '🏷️',
			title: __( 'Fee for products or categories', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'Add a surcharge when specific items are in the cart.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Category surcharge', 'wpactpro-shipping-rate-builder' ),
				conditions: [ { type: 'contains_category', operator: 'in', value: [] } ],
				cost: { ...base.cost, amount: 10 },
				display: { label: __( 'Special handling', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '🧾',
			title: __( 'Small order fee', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'Add a fee when the cart total is under an amount.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Small order fee', 'wpactpro-shipping-rate-builder' ),
				conditions: [ { type: 'cart_subtotal', operator: 'under', value: 25 } ],
				cost: { ...base.cost, amount: 4.99 },
				display: { label: __( 'Small order fee', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '🧮',
			title: __( 'Percent of cart total', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'Shipping calculated as a percentage of the cart subtotal.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Percentage rate', 'wpactpro-shipping-rate-builder' ),
				cost: { ...base.cost, type: 'percentage', amount: 5 },
				display: { label: __( 'Shipping & handling', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '📍',
			title: __( 'Flat rate for a region', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'One fixed price for a shipping zone you choose.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Regional flat rate', 'wpactpro-shipping-rate-builder' ),
				zone_scope: 'selected',
				display: { label: __( 'Delivery', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '🚫',
			title: __( 'Show only this rate when it applies', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'When this rule matches, all other shipping options are hidden.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'Exclusive rate', 'wpactpro-shipping-rate-builder' ),
				behavior: { hide_others: true },
				display: { label: __( 'Delivery', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
		{
			icon: '✏️',
			title: __( 'Start from scratch', 'wpactpro-shipping-rate-builder' ),
			sub: __( 'An empty rule — set your own conditions and price.', 'wpactpro-shipping-rate-builder' ),
			draft: {
				...base,
				title: __( 'New rule', 'wpactpro-shipping-rate-builder' ),
				display: { label: __( 'Delivery', 'wpactpro-shipping-rate-builder' ), description: '' },
			},
		},
	];
}

export default function GoalPicker( { onPick } ) {
	return (
		<div>
			<div className="wpsr-goals">
				{ goals().map( ( goal ) => (
					<button
						key={ goal.title }
						type="button"
						className="wpsr-goal"
						onClick={ () =>
							onPick(
								JSON.parse( JSON.stringify( goal.draft ) )
							)
						}
					>
						<span
							className="wpsr-goal-icon"
							aria-hidden="true"
						>
							{ goal.icon }
						</span>
						<strong>{ goal.title }</strong>
						<span>{ goal.sub }</span>
					</button>
				) ) }
			</div>
		</div>
	);
}
