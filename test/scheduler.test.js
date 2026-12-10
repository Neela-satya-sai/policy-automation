'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cronMatches, schedule } = require('../src/scheduler');
const { openDb, setSetting } = require('../src/db');
const { isAppealWindowOpen } = require('../src/appealWindow');

test('cron: 09:00 on the 1st of the month', () => {
  const expr = '0 9 1 * *';
  assert.equal(cronMatches(expr, new Date('2026-12-01T09:00:00Z')), true);
  assert.equal(cronMatches(expr, new Date('2026-12-01T09:01:00Z')), false);
  assert.equal(cronMatches(expr, new Date('2026-12-02T09:00:00Z')), false);
});

test('cron: steps and lists', () => {
  assert.equal(cronMatches('*/15 * * * *', new Date('2026-12-01T10:30:00Z')), true);
  assert.equal(cronMatches('*/15 * * * *', new Date('2026-12-01T10:31:00Z')), false);
  assert.equal(cronMatches('0 9 1,15 * *', new Date('2026-12-15T09:00:00Z')), true);
});

test('cron: rejects malformed expressions', () => {
  assert.throws(() => cronMatches('0 9 1 *', new Date()), /5 fields/);
});

test('scheduler fires once per matching minute, never twice', async () => {
  let calls = 0;
  const clock = new Date('2026-12-01T09:00:10Z');
  const s = schedule('0 9 1 * *', async () => { calls++; }, { tickMs: 1_000_000, now: () => clock });
  await s.tick();
  await s.tick(); // same minute again
  s.stop();
  assert.equal(calls, 1);
});

test('scheduler does not overlap a slow run', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((r) => (release = r));
  let minute = 0;
  const now = () => new Date(Date.UTC(2026, 11, 1, 9, 0, 0) + minute * 0); // always matches
  const s = schedule('* * * * *', async () => { calls++; await gate; }, { tickMs: 1_000_000, now });
  const first = s.tick(); // starts and blocks
  await s.tick();         // skipped: previous run still going
  release();
  await first;
  s.stop();
  assert.equal(calls, 1);
});

test('scheduler survives a crashing job and reports the error', async () => {
  const errors = [];
  const s = schedule('* * * * *', async () => { throw new Error('boom'); }, {
    tickMs: 1_000_000,
    now: () => new Date('2026-12-01T09:00:00Z'),
    onError: (e) => errors.push(e.message),
  });
  await s.tick();
  s.stop();
  assert.deepEqual(errors, ['boom']);
});

test('appeal window is config-driven (change data, not code)', () => {
  const db = openDb();
  const day = (d) => new Date(`${d}T12:00:00Z`);

  assert.equal(isAppealWindowOpen(db, day('2026-08-15')).open, false); // not configured

  setSetting(db, 'appeal_window', { start: '2026-08-01', end: '2026-09-01' });
  assert.equal(isAppealWindowOpen(db, day('2026-07-31')).open, false); // day before
  assert.equal(isAppealWindowOpen(db, day('2026-08-01')).open, true);  // first day
  assert.equal(isAppealWindowOpen(db, day('2026-09-01')).open, true);  // last day
  assert.equal(isAppealWindowOpen(db, day('2026-09-02')).open, false); // day after

  setSetting(db, 'appeal_window', { start: '2026-08-01', end: '2026-09-30' }); // admin edit
  assert.equal(isAppealWindowOpen(db, day('2026-09-02')).open, true);
});
