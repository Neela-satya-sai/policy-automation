'use strict';

const { getSetting } = require('./db');

// The filing window is configuration stored in the database. An admin changes the
// dates and the very next request sees them: no code release, no restart.
// Stored shape: { "start": "2026-08-01", "end": "2026-09-01" } (both inclusive).
function isAppealWindowOpen(db, now = new Date()) {
  const win = getSetting(db, 'appeal_window');
  if (!win || !win.start || !win.end) {
    return { open: false, reason: 'Appeal window is not configured' };
  }
  const today = now.toISOString().slice(0, 10); // ISO dates compare correctly as strings
  if (today < win.start) return { open: false, reason: `Opens on ${win.start}` };
  if (today > win.end) return { open: false, reason: `Closed on ${win.end}` };
  return { open: true, reason: `Open until ${win.end}` };
}

module.exports = { isAppealWindowOpen };
