-- PostgreSQL port of the SQLite schema (src/db.js).
-- Run: psql -d yourdb -f postgres/01_schema.sql

DROP TABLE IF EXISTS reminder_log;
DROP TABLE IF EXISTS appeals;
DROP TABLE IF EXISTS settings;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  user_id INT PRIMARY KEY,
  email   TEXT NOT NULL
);

CREATE TABLE appeals (
  appeal_id  INT PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users (user_id),
  status     TEXT NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'WITHDRAWN')),
  created_at TIMESTAMPTZ NOT NULL            -- was TEXT in SQLite
);

-- Speeds up "who has a DRAFT?" and the join on user_id.
CREATE INDEX idx_appeals_user_status ON appeals (user_id, status);

-- Business rules as data. JSONB instead of a JSON string in a TEXT column:
-- Postgres can validate it and query inside it (value->>'start').
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

-- The idempotency guard: one row per user per month.
CREATE TABLE reminder_log (
  user_id        INT         NOT NULL REFERENCES users (user_id),
  reminder_month CHAR(7)     NOT NULL CHECK (reminder_month ~ '^\d{4}-\d{2}$'),  -- '2026-12'
  status         TEXT        NOT NULL CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
  attempts       INT         NOT NULL DEFAULT 0,
  last_error     TEXT,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, reminder_month)
);