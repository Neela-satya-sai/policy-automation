'use strict';

const { nullLogger } = require('./logger');

const monthKey = (date) => date.toISOString().slice(0, 7); // '2026-12'

// Users who still have a DRAFT appeal and have NOT already been handled this month.
// "Handled" = a SENT row, or a row that already used up its retry budget.
// FAILED/PENDING rows below the budget are picked up again, so a rerun only does
// the remaining work. This is the partial-failure recovery.
const CANDIDATES_SQL = `
  SELECT u.user_id, u.email, COUNT(*) AS draft_count
  FROM users u
  JOIN appeals a ON a.user_id = u.user_id
  WHERE a.status = 'DRAFT'
    AND NOT EXISTS (
      SELECT 1
      FROM reminder_log r
      WHERE r.user_id = u.user_id
        AND r.reminder_month = ?
        AND (r.status = 'SENT' OR r.attempts >= ?)
    )
  GROUP BY u.user_id, u.email
  ORDER BY u.user_id
`;

// Claim the (user, month) slot BEFORE sending. The primary key makes the claim
// atomic: two concurrent runs cannot both create it.
const CLAIM_SQL = `
  INSERT INTO reminder_log (user_id, reminder_month, status, attempts, updated_at)
  VALUES (?, ?, 'PENDING', 1, ?)
  ON CONFLICT (user_id, reminder_month) DO UPDATE
    SET status = 'PENDING', attempts = reminder_log.attempts + 1, updated_at = excluded.updated_at
`;

async function runReminderJob({
  db,
  mailer,
  now = new Date(),
  logger = nullLogger,
  maxAttempts = 3,
} = {}) {
  const month = monthKey(now);
  const stamp = now.toISOString();
  const summary = { month, candidates: 0, sent: 0, failed: 0 };

  const candidates = db.prepare(CANDIDATES_SQL).all(month, maxAttempts);
  summary.candidates = candidates.length;
  logger.info('reminder job started', { month, candidates: candidates.length });

  const claim = db.prepare(CLAIM_SQL);
  const markSent = db.prepare(
    `UPDATE reminder_log SET status='SENT', last_error=NULL, updated_at=?
     WHERE user_id=? AND reminder_month=?`
  );
  const markFailed = db.prepare(
    `UPDATE reminder_log SET status='FAILED', last_error=?, updated_at=?
     WHERE user_id=? AND reminder_month=?`
  );

  for (const user of candidates) {
    claim.run(user.user_id, month, stamp);
    try {
      await mailer.send({
        to: user.email,
        subject: 'You have unsubmitted appeal drafts',
        body:
          `You have ${user.draft_count} draft appeal(s). ` +
          'Please submit or delete them in the portal.',
      });
      markSent.run(stamp, user.user_id, month);
      summary.sent += 1;
      logger.info('reminder sent', { userId: user.user_id });
    } catch (err) {
      // One bad address must not stop the other users.
      markFailed.run(String(err.message), stamp, user.user_id, month);
      summary.failed += 1;
      logger.error('reminder failed', { userId: user.user_id, error: err.message });
    }
  }

  logger.info('reminder job finished', summary);
  return summary;
}

module.exports = { runReminderJob, monthKey };
