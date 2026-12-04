# Implementation Plan — 2-Hour Assessment Sprint

> **Rule of thumb:** A small, rock-solid product that survives crashes and concurrent replicas beats a large product that breaks under failure.

---

## Phase 0: Setup & Orientation
- [x] Verify all work is happening strictly inside `starter/`.
- [x] Use the scaffold environment defaults for local assessment. Copy `.env.example` to `.env` if overrides are needed.
- [x] Start Docker services with `docker compose up -d`. The initial doctor run identified missing services, and the passing harness runs confirmed MongoDB, Redis, Pigeon, and Mock IdP were reachable.
- [x] Read `START_HERE.md`, `BRIEF.md`, `PIGEON.md`, `SUBMISSION.md`, `scaffold/README.md`, and `harness/check.js`.
- [x] Commit the starter baseline and Phase 1 together in the initial commit `042baf5`.

---

## Phase 1: Core Backend Architecture
- [x] Install `mongoose` and `ioredis` (plus any needed Express/validation packages) in `scaffold/server/`.
- [x] Wire `config.ts`, `db.ts` (Mongoose), and `redis.ts` (`ioredis`) with graceful shutdown on `SIGINT`/`SIGTERM`.
- [x] Implement Mock IdP (`:4020`) authentication & session handling (backed by MongoDB/Redis—no in-memory sessions).
- [x] Define Mongoose models with required unique indexes for idempotency and concurrency safety.
- [x] Implement core API routes and Pigeon (`:4010`) integration with strict timeouts, error handling, and idempotency keys.
- [x] Run `npx tsc --noEmit` in `scaffold/server/`.
- [x] Commit the backend milestone (`042baf5`). Continue committing at each milestone or about every 15 minutes.

---

## Phase 2: First Chaos & Contract Check

- [x] Run the harness one public level at a time. The harness launches the backend on the ports it assigns.
- [x] Level 1 passed 24/24. Webhook validation, ordering, deduplication, claims, retries, and outage recovery passed. Commit `1318bc6`.
- [x] Level 5 passed 15/15. Login, tenant isolation, live WebSocket events, and replay passed across two replicas. Commit `d75e0cb`.
- [x] Level 2 passed 14/14. Inbound messages and accepted replies survived process kills and restarts. Commit `dba6901`.
- [x] Level 3 passed 22/22. Shared rate limiting and replica failover passed. Commit `a6a791a`.
- [x] Record the 75/75 public result and open decisions in [decisions.md](decisions.md). The public runs required no backend fixes.
- Level 4 requires the private grader fixture. The replay gap identified here was addressed in Phase 5.

PowerShell could not find `sh`. Levels 1 and 5 ran in Git Bash. Levels 2 and 3 ran from Git Bash in a Node 22 Docker Desktop container for Unix process-group kills.

---

## Phase 3: React Frontend

- [x] Inspect the Vite scaffold and configure both dev and preview proxies to the backend on port 4000.
- [x] Build a typed API client and reusable inbox, thread, and request-feedback components.
- [x] Wire sign-in, workspace selection, pagination, conversation history, claims, close/reopen, replies, and delivery status.
- [x] Reconnect WebSockets with a per-workspace replay cursor and refresh the inbox on relevant updates.
- [x] Run the frontend typecheck and production build. Smoke-test the preview with the real backend through the API and WebSocket proxies.
- [x] Update the README with clean-clone, dev, build, and preview commands.
- [x] Commit the frontend milestone (`feat(web): build the Switchboard support inbox`).

---

## Phase 4: Manual End-to-End UI Testing

- [x] Open two browser tabs against the backend on port 4000, using separate browser profiles for Ben and Eli.
- [x] Verify mock sign-in, workspace selection and isolation, conversation history, claim, close, and reopen.
- [x] Send an outbound reply and confirm delivery in both tabs. Generate an inbound Pigeon message and confirm it appears in both tabs.
- [x] Disconnect a browser WebSocket and reopen it with its last sequence. Verify that the missed message is replayed.
- [x] Verify Redis connectivity, authenticated WebSocket upgrades, and shared outbound throttling. Force a two-second provider cooldown and verify that competing send loops honor it and reuse the idempotency key on retry.
- [x] Fix missing realtime events for conversation state changes and queued outbound replies. Retest the two-tab workflow and run the backend typecheck.

## Phase 5: Replay Durability and Public Harness

- [x] Move replay events into a dedicated MongoDB collection with a unique workspace/sequence index and a retention policy.
- [x] Preserve ordered, tenant-scoped replay across replicas. Define how clients recover when their cursor predates retained history.
- [x] Eliminate the crash window between a durable inbox mutation and its replay event. Verify recovery after process kills around both writes and confirm that retries do not duplicate events.
- [x] Run all public levels of the Raven harness (`node harness/check.js --full`) through Git Bash with Node 22 in Docker Desktop. All public levels passed, for 75/75.

## Phase 6: Bonus Billing

- [x] Read `BONUS_BILLING.md` and `PAYBOX.md`, then implement the billing flows they specify.
- [x] Use idempotency keys and durable billing state to handle duplicate requests, concurrent retries, provider timeouts, and failures without double charges.
- [x] Verify successful and failed payments, concurrent requests, seat proration and credits, renewal cancellation, forged webhooks, and admin access. Rerun all public harness levels through Git Bash and Docker Node 22 (75/75).

## Phase 7: Documentation and Final Verification

- [x] Add clean-clone setup, development, build, and preview commands to `README.md`.
- [x] Record initial architecture decisions and public harness results in `decisions.md`.
- [ ] Finalize `decisions.md` with the shipped architecture, assumptions, trade-offs, and known limitations. Update `README.md` for the final implementation.
- [ ] Run the full public harness on the final code, save `CHECK_REPORT.json`, and reconcile both documents with the actual results. Keep private level 4 marked unverified unless its fixture is available.
- [ ] Verify the documented clean-clone commands and commit the final docs and report.

## Phase 8: Submission Checklist

- [ ] Export all AI logs from this session into `ai-logs/` in the tool’s original export format. Include exports from any other AI sessions used for the assessment, as required by `SUBMISSION.md`.
- [ ] Scan the exports for accidental secrets and verify that the required files are present, including `README.md`, `decisions.md`, `switchboard.json`, and `CHECK_REPORT.json`.
- [ ] Commit and push the submission files, then capture the full commit SHA with `git rev-parse HEAD`.
- [ ] Follow `SUBMISSION.md` to make the repository public, confirm it opens without sign-in, and submit the form with the final SHA before the deadline.
