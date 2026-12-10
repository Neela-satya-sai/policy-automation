'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { seed } = require('../src/seed');
const { createFakeMailer } = require('../src/mailer');
const { runReminderJob } = require('../src/reminderJob');

const DEC = new Date('2026-12-01T09:00:00Z');
const JAN = new Date('2027-01-01T09:00:00Z');

function setup(failFor = []) {
  const db = openDb();
  seed(db);
  const mailer = createFakeMailer({ failFor: new Set(failFor) });
  return { db, mailer };
}

test('only users with a DRAFT appeal are reminded', async () => {
  const { db, mailer } = setup();
  const s = await runReminderJob({ db, mailer, now: DEC });
  const to = mailer.outbox.map((m) => m.to).sort();
  // Meena (only submitted) and Kiran (no appeals) are excluded.
  assert.deepEqual(to, ['asha@example.com', 'ravi@example.com', 'suresh@bad-address.test']);
  assert.equal(s.sent, 3);
});

test('draft count is correct per user', async () => {
  const { db, mailer } = setup();
  await runReminderJob({ db, mailer, now: DEC });
  const asha = mailer.outbox.find((m) => m.to === 'asha@example.com');
  assert.match(asha.body, /2 draft appeal/);
});

test('idempotent: running twice in the same month sends nothing new', async () => {
  const { db, mailer } = setup();
  await runReminderJob({ db, mailer, now: DEC });
  const again = await runReminderJob({ db, mailer, now: DEC });
  assert.equal(mailer.outbox.length, 3);
  assert.equal(again.candidates, 0);
});

test('partial failure: rerun retries ONLY the failed user', async () => {
  const { db, mailer } = setup(['suresh@bad-address.test']);
  const first = await runReminderJob({ db, mailer, now: DEC });
  assert.equal(first.sent, 2);
  assert.equal(first.failed, 1);

  mailer.failFor.clear();
  const second = await runReminderJob({ db, mailer, now: DEC });
  assert.equal(second.candidates, 1);
  assert.equal(second.sent, 1);
  assert.equal(mailer.outbox.length, 3); // 2 + 1, no duplicates
});

test('one failing address does not stop the others', async () => {
  const { db, mailer } = setup(['asha@example.com']);
  await runReminderJob({ db, mailer, now: DEC });
  assert.ok(mailer.outbox.some((m) => m.to === 'ravi@example.com'));
});

test('retry budget: a permanently failing user stops after maxAttempts', async () => {
  const { db, mailer } = setup(['suresh@bad-address.test']);
  for (let i = 0; i < 5; i++) await runReminderJob({ db, mailer, now: DEC, maxAttempts: 3 });
  const row = db
    .prepare("SELECT attempts, status FROM reminder_log WHERE user_id = 5 AND reminder_month = '2026-12'")
    .get();
  assert.equal(row.attempts, 3);
  assert.equal(row.status, 'FAILED');
});

test('a new month sends again', async () => {
  const { db, mailer } = setup();
  await runReminderJob({ db, mailer, now: DEC });
  const jan = await runReminderJob({ db, mailer, now: JAN });
  assert.equal(jan.sent, 3);
  assert.equal(mailer.outbox.length, 6);
});

test('database enforces one log row per user per month', () => {
  const { db } = setup();
  const ins = db.prepare(
    "INSERT INTO reminder_log (user_id, reminder_month, status, updated_at) VALUES (1, '2026-12', 'SENT', 'x')"
  );
  ins.run();
  assert.throws(() => ins.run(), /UNIQUE|constraint/i);
});

test('a user who submits their draft is no longer reminded', async () => {
  const { db, mailer } = setup();
  db.prepare("UPDATE appeals SET status = 'SUBMITTED' WHERE user_id = 1").run();
  await runReminderJob({ db, mailer, now: DEC });
  assert.ok(!mailer.outbox.some((m) => m.to === 'asha@example.com'));
});
