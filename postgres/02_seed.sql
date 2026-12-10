-- Same sample data as src/seed.js.
--  1 Asha   - 2 drafts                -> reminded
--  2 Ravi   - draft + submitted       -> reminded (still has a draft)
--  3 Meena  - only submitted          -> NOT reminded
--  4 Kiran  - no appeals at all       -> NOT reminded
--  5 Suresh - 1 draft (bad address)   -> mail fails, retried on the next run

INSERT INTO users (user_id, email) VALUES
  (1, 'asha@example.com'),
  (2, 'ravi@example.com'),
  (3, 'meena@example.com'),
  (4, 'kiran@example.com'),
  (5, 'suresh@bad-address.test');

INSERT INTO appeals (appeal_id, user_id, status, created_at) VALUES
  (1, 1, 'DRAFT',     '2026-10-01'),
  (2, 1, 'DRAFT',     '2026-11-20'),
  (3, 2, 'DRAFT',     '2026-11-02'),
  (4, 2, 'SUBMITTED', '2026-09-15'),
  (5, 3, 'SUBMITTED', '2026-08-20'),
  (6, 5, 'DRAFT',     '2026-11-25');

INSERT INTO settings (key, value) VALUES
  ('appeal_window', '{"start": "2026-08-01", "end": "2026-09-01"}');