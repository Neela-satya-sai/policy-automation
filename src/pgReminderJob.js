'use strict';

const { nullLogger } = require('./logger');
const { monthKey } = require('./reminderJob');

// One statement does the whole claim. Postgres returns exactly the users THIS run now owns:
//  - new users for the month are inserted as PENDING
//  - FAILED rows are retried (until maxAttempts)
//  - PENDING rows are retried only after the lease expires (a crashed run), never while a live run is working
//  - SENT rows are never touched
// $1 = month ('2026-12'), $2 = max attempts, $3 = lease ('15 minutes')
const CLAIM_SQL = `
  WITH candidates AS (
    SELECT u.user_id, u.email, COUNT(*)::int AS draft_count
    FROM users u
    JOIN appeals a ON a.user_id = u.user_id
    WHERE a.status = 'DRAFT'
    GROUP BY u.user_id, u.email
  ),
  claimed AS (
    INSERT INTO reminder_log (user_id, reminder_month, status, attempts, updated_at)
    SELECT user_id, $1::char(7), 'PENDING', 1, now() FROM candidates
    ON CONFLICT (user_id, reminder_month) DO UPDATE
      SET status = 'PENDING',
          attempts = reminder_log.attempts + 1,
          updated_at = now()
      WHERE reminder_log.attempts < $2::int
        AND (reminder_log.status = 'FAILED'
             OR (reminder_log.status = 'PENDING'
                 AND reminder_log.updated_at < now() - $3::interval))
    RETURNING user_id
  )
  SELECT c.user_id, c.email, c.draft_count
  FROM claimed
  JOIN candidates c USING (user_id)
  ORDER BY c.user_id
`;

const MARK_SENT_SQL = `
  UPDATE reminder_log
  SET status = 'SENT', last_error = NULL, updated_at = now()
  WHERE user_id = $1 AND reminder_month = $2
`;

const MARK_FAILED_SQL = `
  UPDATE reminder_log
  SET status = 'FAILED', last_error = $3, updated_at = now()
  WHERE user_id = $1 AND reminder_month = $2
`;

async function runReminderJobPg({
  pool,
  mailer,
  now = new Date(),
  logger = nullLogger,
  maxAttempts = 3,
  lease = '15 minutes',
} = {}) {
  const month = monthKey(now);
  const summary = { month, claimed: 0, sent: 0, failed: 0 };

  const { rows: users } = await pool.query(CLAIM_SQL, [month, maxAttempts, lease]);
  summary.claimed = users.length;
  logger.info('reminder job started', { month, claimed: users.length });

  for (const user of users) {
    try {
      await mailer.send({
        to: user.email,
        subject: 'You have unsubmitted appeal drafts',
        body:
          `You have ${user.draft_count} draft appeal(s). ` +
          'Please submit or delete them in the portal.',
      });
      await pool.query(MARK_SENT_SQL, [user.user_id, month]);
      summary.sent += 1;
      logger.info('reminder sent', { userId: user.user_id });
    } catch (err) {
      // One bad address must not stop the other users.
      await pool.query(MARK_FAILED_SQL, [user.user_id, month, String(err.message)]);
      summary.failed += 1;
      logger.error('reminder failed', { userId: user.user_id, error: err.message });
    }
  }

  logger.info('reminder job finished', summary);
  return summary;
}

module.exports = { runReminderJobPg, CLAIM_SQL };