# Implementation Plan — 2-Hour Assessment Sprint

> **Rule of thumb:** A small, rock-solid product that survives crashes and concurrent replicas beats a large product that breaks under failure.

---

## Phase 0: Setup & Orientation (0:00 – 0:10)
- [x] Verify all work is happening strictly inside `starter/`.
- [x] Use the scaffold environment defaults for local assessment. Copy `.env.example` to `.env` if overrides are needed.
- [x] Start Docker services with `docker compose up -d`. The initial doctor run identified missing services, and the passing harness runs confirmed MongoDB, Redis, Pigeon, and Mock IdP were reachable.
- [x] Read `START_HERE.md`, `BRIEF.md`, `PIGEON.md`, `SUBMISSION.md`, `scaffold/README.md`, and `harness/check.js`.
- [x] Commit the starter baseline and Phase 1 together in the initial commit `042baf5`.

---

## Phase 1: Core Backend Architecture (0:10 – 0:45)
- [x] Install `mongoose` and `ioredis` (plus any needed Express/validation packages) in `scaffold/server/`.
- [x] Wire `config.ts`, `db.ts` (Mongoose), and `redis.ts` (`ioredis`) with graceful shutdown on `SIGINT`/`SIGTERM`.
- [x] Implement Mock IdP (`:4020`) authentication & session handling (backed by MongoDB/Redis—no in-memory sessions).
- [x] Define Mongoose models with required unique indexes for idempotency and concurrency safety.
- [x] Implement core API routes and Pigeon (`:4010`) integration with strict timeouts, error handling, and idempotency keys.
- [x] Run `npx tsc --noEmit` in `scaffold/server/`.
- [x] Commit the backend milestone (`042baf5`). Continue committing at each milestone or about every 15 minutes.

---

## Phase 2: First Chaos & Contract Check (0:45 – 0:55)

- [x] Run the harness one public level at a time. The harness launches the backend on the ports it assigns.
- [x] Level 1 passed 24/24. Webhook validation, ordering, deduplication, claims, retries, and outage recovery passed. Commit `1318bc6`.
- [x] Level 5 passed 15/15. Login, tenant isolation, live WebSocket events, and replay passed across two replicas. Commit `d75e0cb`.
- [x] Level 2 passed 14/14. Inbound messages and accepted replies survived process kills and restarts. Commit `dba6901`.
- [x] Level 3 passed 22/22. Shared rate limiting and replica failover passed. Commit `a6a791a`.
- [x] Record the 75/75 public result and open decisions in [decisions.md](decisions.md). The public runs required no backend fixes.
- Level 4 requires the private grader fixture. The known replay gap between an inbox write and event publication remains open.

PowerShell could not find `sh`. Levels 1 and 5 ran in Git Bash. Levels 2 and 3 ran from Git Bash in a Node 22 Docker Desktop container for Unix process-group kills.

---

## Phase 3: React Frontend (0:55 – 1:25)

- [x] Inspect the Vite scaffold and configure both dev and preview proxies to the backend on port 4000.
- [x] Build a typed API client and reusable inbox, thread, and request-feedback components.
- [x] Wire sign-in, workspace selection, pagination, conversation history, claims, close/reopen, replies, and delivery status.
- [x] Reconnect WebSockets with a per-workspace replay cursor and refresh the inbox on relevant updates.
- [x] Run the frontend typecheck and production build. Smoke-test the preview with the real backend through the API and WebSocket proxies.
- [x] Update the README with clean-clone, dev, build, and preview commands.
- [x] Commit the frontend milestone (`feat(web): build the Switchboard support inbox`).

---

## Phase 4: Hardening & Documentation (1:25 – 1:50)
- [ ] Re-run `node harness/check.js` and fix any remaining reliability or edge-case failures.
- [ ] **Decision gate:** Only attempt `BONUS_BILLING.md` / `PAYBOX.md` if core checks are 100% green with time to spare. Otherwise, skip it and document the trade-off honestly.
- [x] Add initial clean-clone setup and run instructions to `README.md`.
- [x] Record open architecture decisions and Phase 2 results in `decisions.md`.
- [ ] Finalize the submission decision note with what shipped, what was cut, assumptions, and known limitations.
- [ ] Commit (`docs: add README and architecture decision notes`).

---

## Phase 5: Freeze & Submit (1:50 – 2:00)
- [ ] **Stop coding at 1:50.**
- [ ] Run `node harness/check.js` one final time and save the report file into the repo (per `SUBMISSION.md`).
- [ ] Close/finish the AI chat, then run your local log-export script from PowerShell to populate `ai-logs/`.
- [ ] Scan `ai-logs/` for any accidental secrets (`sk-`, `AIza`, `ghp_`).
- [ ] Push final commit, copy full SHA (`git rev-parse HEAD`), flip GitHub repo from **Private → Public**, and submit the form before **2:00**.