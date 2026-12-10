'use strict';

// A fake mailer so the project runs anywhere. In production, replace send()
// with SES / SendGrid / SMTP. The job only depends on this one-method interface,
// which also makes it trivial to test failures.
function createFakeMailer({ failFor = new Set() } = {}) {
  const outbox = [];
  return {
    outbox,
    failFor, // tests can mutate this to simulate recovery
    async send({ to, subject, body }) {
      if (failFor.has(to)) throw new Error(`SMTP failure for ${to}`);
      outbox.push({ to, subject, body });
    },
  };
}

module.exports = { createFakeMailer };
