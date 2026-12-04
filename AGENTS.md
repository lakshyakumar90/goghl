# AGENTS.md — GoGHL.ai 2-Hour Sprint Assessment

## 1. Scope & Workspace Boundaries (Strict)
- **Work ONLY inside the `starter/` directory.** Ignore any sibling folders outside `starter/` (such as `1/`, `2/`, `preflight/`, etc.).
- **Build on top of `starter/scaffold/`:**
  - Backend: `starter/scaffold/server/` (Node.js 22 + TypeScript, listening on `PORT` / default `:4000`)
  - Frontend: `starter/scaffold/web/` (React 19 + TypeScript + Vite)
- **Do NOT modify** infrastructure, mock services, or grading files:
  - `starter/docker-compose.yml`
  - `starter/idp/`
  - `starter/pigeon/`
  - `starter/paybox/`
  - `starter/harness/` (`check.js`, `doctor.js`, `run-mocks.js`)
  - `starter/switchboard.json`

## 2. Tech Stack & Code Structure
- **Database:** MongoDB via **Mongoose** (`mongoose`) with explicit schemas, indexes, and unique constraints.
- **Cache / Locks / Coordination:** Redis via **`ioredis`**.
- **Backend structure (`starter/scaffold/server/src/`):**
  - Keep existing `config.ts`, `db.ts`, `redis.ts`, `index.ts` clean and extend them.
  - Organize new code into `models/`, `routes/`, `controllers/`, `services/`, and `middleware/`.
- **Frontend (`starter/scaffold/web/src/`):**
  - Keep UI clean, minimal, and functional. Prioritize working end-to-end flows over visual polish.
- **Scope priority:** Focus 100% on `BRIEF.md` and `PIGEON.md` first. **Skip `BONUS_BILLING.md` and `PAYBOX.md`** unless all core checks in `harness/check.js` are passing reliably and time remains.

## 3. Resilience & Fault-Tolerance (Chaos-Tested)
The grading harness (`harness/check.js`) will simulate bad network conditions, process kills/restarts, and multiple concurrent server replicas:
- **Zero in-memory state:** Never store sessions, locks, queues, or business state in Node.js memory. Use MongoDB for durable state and Redis (`ioredis`) for distributed locks, caching, and rate limiting.
- **Idempotency:** Protect all mutating endpoints and external provider calls (Pigeon/IdP) with idempotency keys (MongoDB unique indexes or Redis `SET NX EX`) so retries and concurrent instances never duplicate records or messages.
- **Outbound timeouts & retries:** Set strict timeouts (3–5s) on all HTTP calls to Pigeon (`:4010`) and Mock IdP (`:4020`). Handle non-2xx responses and network drops gracefully without crashing the server.
- **Graceful shutdown:** Handle `SIGINT` and `SIGTERM` by closing the HTTP server, Mongoose connection, and `ioredis` client cleanly.

## 4. Sprint Speed & Testing Rules
- **Do NOT run full test suites or `harness/check.js` after every small edit.**
- Run a quick TypeScript typecheck (`npx tsc --noEmit`) only after completing a major milestone.
- Run `harness/check.js` only at major checkpoints (once core backend is wired up, after frontend/edge cases, and at the final 1:50 verification) or when I explicitly ask.

## 5. Git Commit Discipline (Mandatory)
- Assessment rules require committing **at least every 15 minutes**.
- After completing any coherent vertical slice (or whenever ~12–15 minutes have elapsed), stop and propose a concise conventional commit (`feat:`, `fix:`, `chore:`) so we never miss the 15-minute window.
- Never commit `node_modules/`, `.env`, or build artifacts.
- Keep `README.md` updated with exact commands to run the app from a clean clone.