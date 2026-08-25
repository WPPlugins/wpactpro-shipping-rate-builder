<?php
namespace WPActpro\ShippingRules\Domain\Condition;

/**
 * Thrown when a rule references a condition type that isn't registered —
 * e.g. after an add-on providing it was deactivated. The engine converts this
 * into a per-rule skip, never a fatal (doc 18).
 */
final class UnknownConditionType extends \RuntimeException {}
