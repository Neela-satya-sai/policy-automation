'use strict';

const { createPool } = require('./pgDb');
const { createLogger } = require('./logger');
const { createFakeMailer } = require('./mailer');
const { runReminderJobPg } = require('./pgReminderJob');

async function main() {
  const pool = createPool();
  const logger = createLogger();
  const mailer = createFakeMailer({ failFor: new Set(['suresh@bad-address.test']) });

  try {
    // Start clean so the demo is repeatable (users, appeals and settings stay as seeded).
    await pool.query('TRUNCATE reminder_log');

    console.log('\n=== 1. Run on 2026-12-01 ===');
    const dec1 = new Date('2026-12-01T09:00:00Z');
    await runReminderJobPg({ pool, mailer, now: dec1, logger });
    console.log('Emails sent:', mailer.outbox.map((m) => m.to));

    console.log('\n=== 2. Same job again (bad address fixed) ===');
    mailer.failFor.clear();
    await runReminderJobPg({ pool, mailer, now: dec1, logger });
    console.log('Total emails:', mailer.outbox.length, '(only the failed user was retried)');

    console.log('\n=== 3. Third run: nothing left to do ===');
    await runReminderJobPg({ pool, mailer, now: dec1, logger });
    console.log('Total emails:', mailer.outbox.length);

    console.log('\n=== 4. Next month sends again ===');
    await runReminderJobPg({ pool, mailer, now: new Date('2027-01-01T09:00:00Z'), logger });
    console.log('Total emails:', mailer.outbox.length);

    const { rows } = await pool.query(
      'SELECT user_id, reminder_month, status, attempts FROM reminder_log ORDER BY reminder_month, user_id'
    );
    console.log('\nreminder_log:');
    console.table(rows);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Demo failed:', err.message);
  process.exit(1);
});