'use strict';

// Policy rules engine.
// Rules are DATA (JSON), not code, so a policy change is a config edit, not a deploy.
// Adding an operator = adding one entry below; evaluate() never changes.

const operators = {
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '==': (a, b) => a === b, // strict on purpose: "5" must not equal 5
  '!=': (a, b) => a !== b,
  in: (a, b) => Array.isArray(b) && b.includes(a),
  contains: (a, b) => typeof a === 'string' && a.includes(b),
};

// Validate rules when they are LOADED/SAVED, not when they are evaluated,
// so a typo like "=>" is caught before it silently never matches.
function validateRules(rules) {
  const problems = [];
  const seen = new Set();
  rules.forEach((r, i) => {
    const label = r && r.id ? r.id : `#${i}`;
    if (!r || typeof r !== 'object') return problems.push(`${label}: rule must be an object`);
    if (!r.id) problems.push(`${label}: missing id`);
    if (r.id && seen.has(r.id)) problems.push(`${label}: duplicate id`);
    seen.add(r.id);
    if (!r.field) problems.push(`${label}: missing field`);
    if (!operators[r.op]) problems.push(`${label}: unsupported op "${r.op}"`);
    if (!('value' in r)) problems.push(`${label}: missing value`);
    if (!r.action) problems.push(`${label}: missing action`);
    if (r.priority !== undefined && !Number.isFinite(r.priority)) {
      problems.push(`${label}: priority must be a number`);
    }
  });
  return problems;
}

function assertValidRules(rules) {
  const problems = validateRules(rules);
  if (problems.length) throw new Error(`Invalid rules:\n - ${problems.join('\n - ')}`);
  return rules;
}

// Returns every matching rule as { ruleId, action, priority }, highest priority first.
// Returning the rule id makes each decision explainable and auditable.
function evaluate(ticket = {}, rules = []) {
  return rules
    .filter((rule) => {
      const check = operators[rule.op];
      if (!check) return false; // unsupported op never matches (validateRules catches it earlier)
      if (!Object.hasOwn(ticket, rule.field)) return false; // missing field never matches
      return check(ticket[rule.field], rule.value);
    })
    .map((rule) => ({ ruleId: rule.id, action: rule.action, priority: rule.priority ?? 0 }))
    .sort((a, b) => b.priority - a.priority);
}

// Convenience: just the actions, in priority order.
function actionsFor(ticket, rules) {
  return evaluate(ticket, rules).map((m) => m.action);
}

// Conflict resolution: when several rules fire, the highest priority wins.
function decide(ticket, rules, fallback = 'STANDARD') {
  const matches = evaluate(ticket, rules);
  return matches.length ? matches[0].action : fallback;
}

module.exports = { operators, validateRules, assertValidRules, evaluate, actionsFor, decide };
