-- The reminder job in PostgreSQL, as a walkthrough you can run top to bottom:
--   psql -d yourdb -f postgres/03_reminder_job.sql
--
-- Differences from the SQLite version:
--   * The claim is one set-based statement (INSERT ... ON CONFLICT ... RETURNING)
--     instead of a SELECT followed by one INSERT per user. Postgres hands back exactly
--     the rows THIS run now owns, so two overlapping runs cannot both claim a user.
--   * A PENDING row is only reclaimed after a lease timeout, so a run that is still
--     in progress is never double-processed. A crashed run is picked up later.

\set ON_ERROR_STOP on
\pset null '(null)'

\set max_attempts 3
\set lease '15 minutes'

-- The claim query (parameters: :month, :max_attempts, :lease), saved as a psql variable.
\set claim_sql 'WITH candidates AS (SELECT u.user_id, u.email, COUNT(*) AS draft_count FROM users u JOIN appeals a ON a.user_id = u.user_id WHERE a.status = ''DRAFT'' GROUP BY u.user_id, u.email), claimed AS (INSERT INTO reminder_log (user_id, reminder_month, status, attempts, updated_at) SELECT user_id, :''month'', ''PENDING'', 1, now() FROM candidates ON CONFLICT (user_id, reminder_month) DO UPDATE SET status = ''PENDING'', attempts = reminder_log.attempts + 1, updated_at = now() WHERE reminder_log.attempts < :max_attempts AND (reminder_log.status = ''FAILED'' OR (reminder_log.status = ''PENDING'' AND reminder_log.updated_at < now() - interval :''lease'')) RETURNING user_id) SELECT c.user_id, c.email, c.draft_count FROM claimed JOIN candidates c USING (user_id) ORDER BY c.user_id'

\echo
\echo '=== Step 1: run on 2026-12-01 -> claims users 1, 2, 5 ==='
\set month 2026-12
:claim_sql;

\echo '--- "send" the emails: users 1 and 2 succeed, user 5 fails (bad address)'
UPDATE reminder_log SET status = 'SENT', last_error = NULL, updated_at = now()
 WHERE reminder_month = :'month' AND user_id IN (1, 2);
UPDATE reminder_log SET status = 'FAILED', last_error = 'SMTP failure for suresh@bad-address.test', updated_at = now()
 WHERE reminder_month = :'month' AND user_id = 5;

SELECT user_id, status, attempts, last_error FROM reminder_log WHERE reminder_month = :'month' ORDER BY user_id;

\echo
\echo '=== Step 2: SAME job run again -> only the failed user (5) is claimed again ==='
:claim_sql;
UPDATE reminder_log SET status = 'SENT', last_error = NULL, updated_at = now()
 WHERE reminder_month = :'month' AND user_id = 5;

\echo
\echo '=== Step 3: run a third time -> nothing to do (idempotent) ==='
:claim_sql;

\echo
\echo '=== Step 4: next month (2027-01) -> everyone with a draft is claimed again ==='
\set month 2027-01
:claim_sql;

\echo
\echo '=== Step 5: a crashed run leaves PENDING rows. Not reclaimed immediately... ==='
:claim_sql;

\echo '--- ...but reclaimed once the lease has expired (rows aged by 20 minutes)'
UPDATE reminder_log SET updated_at = now() - interval '20 minutes' WHERE reminder_month = :'month';
:claim_sql;

\echo
\echo '=== Step 6: the database itself rejects a duplicate log row ==='
\set ON_ERROR_STOP off
INSERT INTO reminder_log (user_id, reminder_month, status, attempts) VALUES (1, '2027-01', 'SENT', 1);
\set ON_ERROR_STOP on

\echo
\echo '=== Appeal window check (data, not code) ==='
SELECT d::date AS day,
       d::date BETWEEN (value->>'start')::date AND (value->>'end')::date AS window_open
FROM settings,
     (VALUES ('2026-07-31'::date), ('2026-08-15'), ('2026-09-02')) AS t(d)
WHERE key = 'appeal_window'
ORDER BY d;

\echo '--- admin extends the window (an UPDATE, no deploy)'
UPDATE settings SET value = jsonb_set(value, '{end}', '"2026-09-30"') WHERE key = 'appeal_window';

SELECT d::date AS day,
       d::date BETWEEN (value->>'start')::date AND (value->>'end')::date AS window_open
FROM settings, (VALUES ('2026-09-02'::date)) AS t(d)
WHERE key = 'appeal_window';