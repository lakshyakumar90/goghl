# Switchboard implementation

The sprint checklist is in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). This document describes how Phase 5 replay works.

## MongoDB replay

- `replayevents` stores one document per event. Its unique `(workspace, seq)` index serves ordered reads. An `expiresAt` TTL index expires events seven days after reservation. The socket query also excludes expired records while MongoDB's TTL monitor catches up.
- Each message or conversation mutation writes its pending event into the same document as the state change. A workspace checkpoint holds one durable reservation and the last committed sequence. Workers can compete across replicas. They reuse the reservation's event ID and sequence to insert the event, remove it from the source outbox, and advance the checkpoint. Sockets read only committed sequences.
- On startup, existing replay rows migrate with their original sequence numbers and deterministic event IDs. Stop older backend replicas before starting the new version so all writers use the new schema.
- A cursor with missing, expired, or reset history receives `{"type":"inbox.resync","after":<seq>}`. The React client returns to page one, clears the stale selection, fetches current inbox data, and continues from the replacement cursor. This control frame has no change sequence of its own.
- Business records remain in MongoDB when replay history expires. Each pending event remains on its source document or in the checkpoint reservation until publication, so projection can resume after a worker interruption.

## Verification

With local MongoDB and Redis running, use the focused replay regression test from `scaffold/server`:

```sh
node --import tsx --test test/replay.test.ts
```

The test uses an isolated MongoDB database and a short-lived Redis session. It exercises the legacy migration, competing claims and projections, worker death around durable mutation and publication, and WebSocket recovery after history expiry. The public harness uses `node harness/check.js --full`. On Windows, launch it from Git Bash with Node 22 in Docker for process-group signals.

Phase 5 passed the focused replay regression test and the full public harness, scoring 75/75. Level 1 scored 24/24, level 2 scored 14/14, level 3 scored 22/22, and level 5 scored 15/15.

## Billing

Workspace admins use the billing page to subscribe and change seat count. The browser sends card details directly to Paybox with the publishable key. The app sends only the token to its authenticated billing endpoint.

A workspace has one pending MongoDB operation at a time. A Redis lease serializes Paybox calls, and stable provider idempotency keys make retries safe if the operation resumes after a crash. The worker records the result and billing state together, then stores the final receipt before clearing the pending operation. Webhooks verify the raw-body signature and refresh the current subscription from Paybox. Periodic reconciliation catches up if a webhook is missed or arrives during a billing operation.
