'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { openDb, setSetting } = require('./db');
const { seed } = require('./seed');
const { createLogger } = require('./logger');
const { createFakeMailer } = require('./mailer');
const { runReminderJob } = require('./reminderJob');
const { schedule } = require('./scheduler');
const { assertValidRules, evaluate, decide } = require('./rules');
const { isAppealWindowOpen } = require('./appealWindow');

const rules = assertValidRules(
  JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'rules.json'), 'utf8'))
);

async function demo() {
  const logger = createLogger();
  const db = openDb();
  seed(db);
  const mailer = createFakeMailer({ failFor: new Set(['suresh@bad-address.test']) });

  console.log('\n=== 1. Monthly reminder job (run on 2026-12-01) ===');
  const dec1 = new Date('2026-12-01T09:00:00Z');
  await runReminderJob({ db, mailer, now: dec1, logger });
  console.log('Emails sent:', mailer.outbox.map((m) => m.to));

  console.log('\n=== 2. Same job run AGAIN by mistake (idempotency) ===');
  mailer.failFor.clear(); // pretend the bad address was fixed
  await runReminderJob({ db, mailer, now: dec1, logger });
  console.log('Total emails now:', mailer.outbox.length, '(only the failed one was retried, no duplicates)');

  console.log('\n=== 3. Next month (a new month sends again) ===');
  await runReminderJob({ db, mailer, now: new Date('2027-01-01T09:00:00Z'), logger });
  console.log('Total emails now:', mailer.outbox.length);

  console.log('\n=== 4. Config-driven appeal window ===');
  const check = (d) => console.log(d, isAppealWindowOpen(db, new Date(`${d}T12:00:00Z`)));
  check('2026-07-31');
  check('2026-08-15');
  check('2026-09-02');
  console.log('Admin extends the window to 2026-09-30 (a data change, no deploy):');
  setSetting(db, 'appeal_window', { start: '2026-08-01', end: '2026-09-30' });
  check('2026-09-02');

  console.log('\n=== 5. Policy rules engine ===');
  const ticket = { amount: 700, country: 'IN', tier: 'gold' };
  console.log('Ticket:', ticket);
  console.log('Matches:', evaluate(ticket, rules));
  console.log('Final decision (highest priority):', decide(ticket, rules));
}

function start() {
  const logger = createLogger();
  const dir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'app.db');
  const isNew = !fs.existsSync(file);
  const db = openDb(file);
  if (isNew) seed(db);
  const mailer = createFakeMailer();

  // 09:00 UTC on the 1st of every month.
  const cron = '0 9 1 * *';
  schedule(cron, (now) => runReminderJob({ db, mailer, now, logger }), {
    onError: (err) => logger.error('job crashed', { error: err.message }),
  });
  logger.info('scheduler started', { cron, note: 'Ctrl+C to stop' });
}

const command = process.argv[2] || 'demo';
if (command === 'demo') demo();
else if (command === 'start') start();
else console.log('Usage: node src/index.js [demo|start]');
