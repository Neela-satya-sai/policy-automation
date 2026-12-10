'use strict';

// A tiny cron-style scheduler, written out so you can explain how timers become
// scheduling. In production prefer node-cron / BullMQ, or a database or OS
// scheduler that survives restarts (see README for the trade-offs).
//
// Cron format: "minute hour day-of-month month day-of-week", evaluated in UTC.
// Supports: *, a number, a list (1,15), and steps (*/5).

function fieldMatches(field, value, min) {
  return field.split(',').some((part) => {
    if (part === '*') return true;
    const step = part.match(/^\*\/(\d+)$/);
    if (step) return (value - min) % Number(step[1]) === 0;
    return Number(part) === value;
  });
}

function cronMatches(expr, date) {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error(`Cron needs 5 fields, got "${expr}"`);
  const [min, hour, dom, mon, dow] = parts;
  return (
    fieldMatches(min, date.getUTCMinutes(), 0) &&
    fieldMatches(hour, date.getUTCHours(), 0) &&
    fieldMatches(dom, date.getUTCDate(), 1) &&
    fieldMatches(mon, date.getUTCMonth() + 1, 1) &&
    fieldMatches(dow, date.getUTCDay(), 0)
  );
}

// Checks the clock on a short tick instead of one giant setTimeout (which would
// overflow for a monthly delay). Two guards:
//  - never fire twice in the same minute
//  - never start a run while the previous one is still going (no overlap)
function schedule(expr, job, { tickMs = 15000, now = () => new Date(), onError = console.error } = {}) {
  cronMatches(expr, new Date()); // validate the expression up front
  let lastFiredMinute = null;
  let running = false;

  const tick = async () => {
    const current = now();
    const minuteKey = current.toISOString().slice(0, 16);
    if (running || minuteKey === lastFiredMinute || !cronMatches(expr, current)) return;
    lastFiredMinute = minuteKey;
    running = true;
    try {
      await job(current);
    } catch (err) {
      onError(err);
    } finally {
      running = false;
    }
  };

  const handle = setInterval(tick, tickMs);
  return { stop: () => clearInterval(handle), tick };
}

module.exports = { cronMatches, schedule };
