'use strict';

// Structured JSON-lines logger. Every automation run should leave a trace
// you can search later (who, what, when, outcome).
function createLogger({ write = (line) => console.log(line), base = {} } = {}) {
  const log = (level, msg, fields = {}) =>
    write(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...base, ...fields }));
  return {
    info: (msg, f) => log('info', msg, f),
    warn: (msg, f) => log('warn', msg, f),
    error: (msg, f) => log('error', msg, f),
  };
}

// Silent logger for tests.
const nullLogger = { info() {}, warn() {}, error() {} };

module.exports = { createLogger, nullLogger };
