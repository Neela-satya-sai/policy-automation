'use strict';

const { DatabaseSync } = require('node:sqlite');

// SQLite keeps the project zero-install. The SQL is deliberately plain
// (JOIN, NOT EXISTS, GROUP BY, ON CONFLICT) so it ports to PostgreSQL/Vertica.
function openDb(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY,
      email   TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appeals (
      appeal_id  INTEGER PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(user_id),
      status     TEXT NOT NULL CHECK (status IN ('DRAFT','SUBMITTED','WITHDRAWN')),
      created_at TEXT NOT NULL
    );

    -- Business rules live here, so changing them needs no code deploy.
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- The idempotency guard: one row per user per month. The PRIMARY KEY means
    -- the database itself refuses a duplicate, even if the job runs twice at once.
    CREATE TABLE IF NOT EXISTS reminder_log (
      user_id        INTEGER NOT NULL,
      reminder_month TEXT    NOT NULL,   -- e.g. '2026-12'
      status         TEXT    NOT NULL CHECK (status IN ('PENDING','SENT','FAILED')),
      attempts       INTEGER NOT NULL DEFAULT 0,
      last_error     TEXT,
      updated_at     TEXT    NOT NULL,
      PRIMARY KEY (user_id, reminder_month)
    );
  `);
  return db;
}

function setSetting(db, key, value) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`
  ).run(key, JSON.stringify(value));
}

function getSetting(db, key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? JSON.parse(row.value) : fallback;
}

module.exports = { openDb, setSetting, getSetting };
