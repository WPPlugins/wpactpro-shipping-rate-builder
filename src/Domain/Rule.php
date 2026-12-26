<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * Rule entity hydrated from its canonical JSON document (doc 08).
 * Unknown document keys are ignored deliberately — downgrade tolerance.
 */
final class Rule {
	private int $id;
	private string $title;
	private string $status;
	private int $priority;
	private string $zone_scope;

	/** @var int[] */
	private array $zones;

	/** @var array[] */
	private array $conditions;

	/** @var array<int, array{conditions: array}> */
	private array $condition_groups;

	private array $cost;
	private string $label;

	/**
	 * Shown under the selected rate at checkout. Plain text; may be empty.
	 *
	 * @var string
	 */
	private string $description = '';

	/**
	 * Shown under every rate at checkout, e.g. "2-3 working days". Plain text; may be empty.
	 *
	 * @var string
	 */
	private string $delivery_time = '';

	private bool $hide_others;

	/**
	 * True when this rule adds to other rates rather than offering one.
	 *
	 * @var bool
	 */
	private bool $surcharge = false;

	private function __construct() {}

	public static function from_document( int $id, array $doc ): self {
		if ( ! is_array( $doc['cost'] ?? null ) ) {
			throw new InvalidRuleConfig( esc_html( "Rule {$id}: cost must be an object" ) );
		}
		if ( ! is_array( $doc['conditions'] ?? array() ) ) {
			throw new InvalidRuleConfig( esc_html( "Rule {$id}: conditions must be a list" ) );
		}
		if ( ! is_array( $doc['condition_groups'] ?? array() ) ) {
			throw new InvalidRuleConfig( esc_html( "Rule {$id}: condition_groups must be a list" ) );
		}
		$rule                   = new self();
		$rule->id               = $id;
		$rule->title            = (string) ( $doc['title'] ?? '' );
		$rule->status           = (string) ( $doc['status'] ?? 'active' );
		$rule->priority         = (int) ( $doc['priority'] ?? 10 );
		$rule->zone_scope       = 'selected' === ( $doc['zone_scope'] ?? 'all' ) ? 'selected' : 'all';
		$rule->zones            = array_map( 'intval', (array) ( $doc['zones'] ?? array() ) );
		$rule->condition_groups = ConditionGroups::from_document( $doc );
		// Flattened for callers that only care whether a condition type is
		// present at all — Frontend\ProgressBar scans this for a threshold.
		$rule->conditions = ConditionGroups::flatten( $rule->condition_groups );
		$rule->cost       = $doc['cost'];
		$display          = (array) ( $doc['display'] ?? array() );
		$rule->label      = '' !== (string) ( $display['label'] ?? '' ) ? (string) $display['label'] : $rule->title;
		// No fallback for these two, unlike the label: an empty value means
		// "show nothing", and the rule's internal title is not customer copy.
		$rule->description   = (string) ( $display['description'] ?? '' );
		$rule->delivery_time = (string) ( $display['delivery_time'] ?? '' );
		$behavior            = (array) ( $doc['behavior'] ?? array() );
		$rule->hide_others   = ! empty( $behavior['hide_others'] );
		$rule->surcharge     = ! empty( $behavior['surcharge'] );
		return $rule;
	}

	public function id(): int {
		return $this->id;
	}

	public function title(): string {
		return $this->title;
	}

	public function is_active(): bool {
		return 'active' === $this->status;
	}

	/**
	 * A rehearsal: evaluated and recorded, but its rate is never offered.
	 *
	 * @since 1.6.0
	 */
	public function is_shadow(): bool {
		return 'shadow' === $this->status;
	}

	/**
	 * Whether the engine should evaluate this rule at all.
	 *
	 * Shadow rules are evaluated — that is the entire point of them — so this is
	 * deliberately wider than is_active(). Only an inactive rule is skipped
	 * outright.
	 *
	 * @since 1.6.0
	 */
	public function is_evaluated(): bool {
		return 'inactive' !== $this->status;
	}

	public function priority(): int {
		return $this->priority;
	}

	/** @return array[] */
	public function conditions(): array {
		return $this->conditions;
	}

	/** @return array<int, array{conditions: array}> */
	public function condition_groups(): array {
		return $this->condition_groups;
	}

	public function cost(): array {
		return $this->cost;
	}

	public function label(): string {
		return $this->label;
	}

	/**
	 * Text shown under the rate at checkout, or '' for none.
	 *
	 * @since 1.11.0
	 */
	public function description(): string {
		return $this->description;
	}

	/**
	 * Delivery estimate shown under the rate at checkout, or '' for none.
	 *
	 * @since 1.11.0
	 */
	public function delivery_time(): string {
		return $this->delivery_time;
	}

	/**
	 * Whether this rule adds to other rates rather than offering one.
	 *
	 * @since 1.8.0
	 */
	public function is_surcharge(): bool {
		return $this->surcharge;
	}

	public function hides_others(): bool {
		return $this->hide_others;
	}

	public function applies_to_zone( int $zone_id ): bool {
		return 'all' === $this->zone_scope || in_array( $zone_id, $this->zones, true );
	}
}
