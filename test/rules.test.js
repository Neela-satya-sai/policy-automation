'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, actionsFor, decide, validateRules } = require('../src/rules');

const rules = [
  { id: 'R1', field: 'amount', op: '>', value: 500, action: 'ESCALATE', priority: 10 },
  { id: 'R2', field: 'country', op: '==', value: 'IN', action: 'FAST_TRACK', priority: 5 },
  { id: 'R3', field: 'tier', op: 'in', value: ['gold'], action: 'PRIORITY', priority: 7 },
];

const cases = [
  ['matches two rules', { amount: 700, country: 'IN', tier: 'silver' }, ['ESCALATE', 'FAST_TRACK']],
  ['boundary: 500 is not > 500', { amount: 500, country: 'US', tier: 'gold' }, ['PRIORITY']],
  ['missing field is skipped', { country: 'IN' }, ['FAST_TRACK']],
  ['empty ticket matches nothing', {}, []],
  ['strict equality: "IN " does not match', { country: 'IN ' }, []],
];

for (const [name, ticket, expected] of cases) {
  test(`evaluate: ${name}`, () => {
    assert.deepEqual(actionsFor(ticket, rules), expected);
  });
}

test('evaluate returns rule ids for auditability', () => {
  const [first] = evaluate({ amount: 900 }, rules);
  assert.equal(first.ruleId, 'R1');
});

test('results are ordered by priority (gold beats IN)', () => {
  assert.deepEqual(actionsFor({ country: 'IN', tier: 'gold' }, rules), ['PRIORITY', 'FAST_TRACK']);
});

test('decide picks the highest-priority action, or the fallback', () => {
  assert.equal(decide({ amount: 900, country: 'IN' }, rules), 'ESCALATE');
  assert.equal(decide({}, rules, 'STANDARD'), 'STANDARD');
});

test('unsupported op never matches and does not throw', () => {
  const bad = [{ id: 'X', field: 'amount', op: '=>', value: 1, action: 'A' }];
  assert.deepEqual(evaluate({ amount: 5 }, bad), []);
});

test('validateRules reports bad rules with their ids', () => {
  const problems = validateRules([
    { id: 'A', field: 'x', op: '=>', value: 1, action: 'Z' },
    { id: 'A', field: 'x', op: '>', value: 1, action: 'Z' },
    { id: 'B', op: '>', value: 1 },
  ]);
  assert.ok(problems.some((p) => p.includes('unsupported op')));
  assert.ok(problems.some((p) => p.includes('duplicate id')));
  assert.ok(problems.some((p) => p.includes('missing field')));
  assert.ok(problems.some((p) => p.includes('missing action')));
});

test('shipped config/rules.json is valid', () => {
  const shipped = require('../config/rules.json');
  assert.deepEqual(validateRules(shipped), []);
});

test('rules are not mutated by evaluation', () => {
  const copy = JSON.parse(JSON.stringify(rules));
  evaluate({ amount: 900 }, rules);
  assert.deepEqual(rules, copy);
});
