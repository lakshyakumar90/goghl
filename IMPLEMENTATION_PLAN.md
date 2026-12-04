# Implementation Plan — 2-Hour Assessment Sprint

> **Rule of thumb:** A small, rock-solid product that survives crashes and concurrent replicas beats a large product that breaks under failure.

---

## Phase 0: Setup & Orientation (0:00 – 0:10)
- [ ] Verify all work is happening strictly inside `starter/`.
- [ ] Copy `.env.example` to `.env`.
- [ ] Start Docker services (`npm run up`) and run `node harness/doctor.js` until MongoDB, Redis, Pigeon (`:4010`), and Mock IdP (`:4020`) all show `PASS`.
- [ ] Read `START_HERE.md`, `BRIEF.md`, `PIGEON.md`, `SUBMISSION.md`, `scaffold/README.md`, and `harness/check.js`.
- [ ] Commit #1: `chore: initial starter setup and environment`

---

## Phase 1: Core Backend Architecture (0:10 – 0:45)
- [ ] Install `mongoose` and `ioredis` (plus any needed Express/validation packages) in `scaffold/server/`.
- [ ] Wire `config.ts`, `db.ts` (Mongoose), and `redis.ts` (`ioredis`) with graceful shutdown on `SIGINT`/`SIGTERM`.
- [ ] Implement Mock IdP (`:4020`) authentication & session handling (backed by MongoDB/Redis—no in-memory sessions).
- [ ] Define Mongoose models with required unique indexes for idempotency and concurrency safety.
- [ ] Implement core API routes and Pigeon (`:4010`) integration with strict timeouts, error handling, and idempotency keys.
- [ ] Run `npx tsc --noEmit` in `scaffold/server/`.
- [ ] Commit every ~15 minutes (`feat(server): ...`).

---

## Phase 2: First Chaos & Contract Check (0:45 – 0:55)
- [ ] Start the backend on `:4000` and run `node harness/check.js` for the first time.
- [ ] Triage failures in priority order:
  1. Contract / HTTP status / payload shape mismatches
  2. Crash recovery / restart failures
  3. Multi-instance concurrency / duplicate write bugs
  4. Network timeout / retry handling
- [ ] Fix critical backend issues and commit (`fix(server): ...`).

---

## Phase 3: React Frontend (0:55 – 1:25)
- [ ] Inspect `scaffold/web/` (`vite.config.ts`, `App.tsx`) and verify API proxy to `:4000`.
- [ ] Build typed API client in `scaffold/web/src/api/`.
- [ ] Implement the core user flows required by `BRIEF.md` (login via Mock IdP, primary views, actions, loading/error states).
- [ ] Keep styling clean and minimal—do not spend time on pixel-perfect CSS.
- [ ] Run `npx tsc --noEmit` in `scaffold/web/` and verify end-to-end flow manually.
- [ ] Commit (`feat(web): ...`).

---

## Phase 4: Hardening & Documentation (1:25 – 1:50)
- [ ] Re-run `node harness/check.js` and fix any remaining reliability or edge-case failures.
- [ ] **Decision gate:** Only attempt `BONUS_BILLING.md` / `PAYBOX.md` if core checks are 100% green with time to spare. Otherwise, skip it and document the trade-off honestly.
- [ ] Update `README.md` with exact clean-clone setup and run instructions.
- [ ] Write the half-page decision note (what was built, what was cut, assumptions made where the brief was silent, and known limitations).
- [ ] Commit (`docs: add README and architecture decision notes`).

---

## Phase 5: Freeze & Submit (1:50 – 2:00)
- [ ] **Stop coding at 1:50.**
- [ ] Run `node harness/check.js` one final time and save the report file into the repo (per `SUBMISSION.md`).
- [ ] Close/finish the AI chat, then run your local log-export script from PowerShell to populate `ai-logs/`.
- [ ] Scan `ai-logs/` for any accidental secrets (`sk-`, `AIza`, `ghp_`).
- [ ] Push final commit, copy full SHA (`git rev-parse HEAD`), flip GitHub repo from **Private → Public**, and submit the form before **2:00**.