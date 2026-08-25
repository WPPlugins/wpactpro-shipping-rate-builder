<?php
namespace WPActpro\ShippingRules\Domain;

/**
 * A schema-invalid rule document reached hydration. Callers (repository,
 * engine boundary) convert this into a per-rule skip — never a fatal (doc 18).
 */
final class InvalidRuleConfig extends \RuntimeException {}
