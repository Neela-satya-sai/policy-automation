# Policy Automation (Node.js)

A small, dependency-free project that shows what "automation" means for a team that codifies
policies: **take a manual or hard-coded rule, move it into data/config, run it reliably on a
schedule, and make it safe to rerun.**

Requires Node 22.5+ (uses built-in `node:test` and `node:sqlite`). No `npm install` needed.

```bash
npm run demo    # end-to-end walkthrough of all four pieces
npm test        # 28 tests
npm start       # runs the scheduler (09:00 UTC on the 1st of every month)
```

## What it automates

| Piece | File | What it shows |
|---|---|---|
| Rules engine | `src/rules.js`, `config/rules.json` | Policies as JSON data. Operator lookup table (no `if` chains), validation on load, priorities, auditable results (`ruleId`). |
| Monthly reminder job | `src/reminderJob.js` | Emails users who still have DRAFT appeals. **Idempotent**: a rerun never double-sends, and after a partial failure only the failed users are retried. |
| Scheduler | `src/scheduler.js` | Cron-style trigger built from a timer, with no double-fire in a minute and no overlapping runs. |
| Config-driven rule | `src/appealWindow.js` | The appeal filing window lives in a DB setting. Change the dates, no deploy. |
| Observability | `src/logger.js` | JSON-line logs for every run and every failure. |

## How the idempotency works (the part interviewers ask about)

1. `reminder_log` has `PRIMARY KEY (user_id, reminder_month)`. The database itself refuses a duplicate.
2. The job **claims** the row before sending, then marks it `SENT` or `FAILED`.
3. Candidates exclude users already `SENT` (or out of retries), so rerunning does only the remaining work.
4. A failure for one user is caught and logged; it never stops the others.

## Interview answers this project backs up

**"What is automation?"**
Replacing repetitive, rule-based manual work with systems that run it consistently and measurably:
less effort, fewer errors, faster turnaround, and policy applied the same way every time.

**"What does an Automation Analyst do?"**
Finds manual or inconsistent processes, gets the rules from stakeholders, codifies them in code and
SQL, tests them, monitors them, and measures impact (time saved, error rate, ticket volume).

**"How do you automate in Node.js?"**
Decide the trigger first: time-based or event-based.
- Time-based: `node-cron` for simple schedules; BullMQ (Redis) when you need retries, persistence and concurrency limits; or a database / OS / cloud scheduler that survives app restarts.
- Event-based: webhooks, queues (RabbitMQ), database triggers.
- Why not just `setInterval`: it dies with the process, runs twice if you run two instances, has no retries or history, and can overlap itself.
- Around the job: idempotency, logging, alerting, config-driven rules.

**"How do you make a job safe to rerun?"** The claim-then-send pattern above, backed by a unique key.

**"How do you test a scheduled job?"** Keep the job logic separate from the schedule and pass `now` in as a parameter. See `test/reminderJob.test.js`: it runs "December" and "January" with fixed dates, no waiting.

**"How do you handle a policy change?"** Rules and the appeal window are data, so an edit replaces a release. Rule validation catches typos at load time.

## Honest limits (say these yourself before they ask)

- SQLite stands in for the real database; the SQL is plain (`JOIN`, `NOT EXISTS`, `GROUP BY`, `ON CONFLICT`) so it ports to PostgreSQL. The mailer is a fake with the same interface a real one would have.
- The scheduler is hand-written to show how scheduling works. In production, use `node-cron`, BullMQ or the database scheduler.
- The job runs in one process. With several instances you would need a distributed lock or a queue so only one runs it (the unique key still prevents duplicate emails).

## Ideas to extend it (pick one and you have a good story)

1. Replace the fake mailer with a real SMTP/SES client behind the same `send()` interface.
2. Port the schema to PostgreSQL and run the same queries.
3. Add a GraphQL endpoint (Apollo) that exposes job runs and rule decisions.
4. Move the schedule to BullMQ repeatable jobs and compare the failure handling.
5. Add a `/rules` admin API that validates before saving.
