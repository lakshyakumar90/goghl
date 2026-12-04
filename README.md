# Switchboard

Switchboard is a multi-workspace support inbox with live conversations, Pigeon replies, and per-seat billing through Paybox.

## Architecture

```mermaid
flowchart LR
    Agent["Support agent"] --> Web["React inbox"]
    Web <-->|"REST and WebSocket"| API["Express backend"]
    Web -->|"Sign in with PKCE"| IdP["Mock identity provider"]
    API -->|"Exchange authorization code"| IdP
    API <--> Mongo["MongoDB: inbox, billing, and replay"]
    API <--> Redis["Redis: sessions and worker coordination"]
    API -->|"Queued replies"| Pigeon["Pigeon simulator"]
    Pigeon -->|"Signed inbound and delivery webhooks"| API
    Web -->|"Card tokenization"| Paybox["Paybox simulator"]
    API -->|"Subscriptions and seat changes"| Paybox
    Paybox -->|"Signed billing webhooks"| API
```

## Run from a clean clone

Use Node.js 22 and Docker with Compose. Run these commands from the repository root:

```sh
npm run up
npm run scaffold:install
npm run scaffold:server
```

Keep the backend running on port 4000. In a second terminal run:

```sh
npm run scaffold:web
```

Open `http://localhost:5173` and choose **Sign in**. Ben belongs to Acme, and Eli can switch between Acme and Globex. From another terminal, run `npm run inbound` to have Pigeon create a conversation in Acme.

The defaults work without an environment file. Copy `.env.example` to `.env` to override settings. For browser login, use the hostname configured in `WEB_ORIGIN` and `OIDC_REDIRECT_URI`. Vite proxies API, login, and WebSocket requests to port 4000.

## Billing simulator

Sign in as Asha for Acme or Chloe for Globex, then open **Billing**. Use the test cards in [PAYBOX.md](PAYBOX.md). The browser sends card details directly to the Paybox simulator on port 4030. Switchboard receives a one-time token.

For the bank-approval card, open **Approve payment at your bank**, approve the payment in the Paybox tab, and return to Switchboard. Billing refreshes automatically. Paybox's test clock controls renewals and retries.

## Build and verify

```sh
npm --prefix scaffold/server run typecheck
npm --prefix scaffold/web run typecheck
npm --prefix scaffold/web run build
npm --prefix scaffold/web run preview
```

Stop the Vite dev server first so the preview can use port 5173. Keep the backend and Docker services running. For deployment, serve `scaffold/web/dist` and proxy `/api`, `/auth`, `/healthz`, and `/ws` to the backend on the same origin. Enable WebSocket upgrades for `/ws`.

Run the focused replay regression with MongoDB and Redis running:

```sh
cd scaffold/server
node --import tsx --test test/replay.test.ts
```

## Assessment harness

Stop the development backend and keep the Compose services running. The harness starts its own backend on port 4000 and resets application data and Pigeon.

```sh
node harness/check.js --full
```

That command writes [CHECK_REPORT.json](CHECK_REPORT.json). The final run passed all public levels (75/75 across levels 1, 2, 3, and 5). Level 4 requires the private grading fixture. See [DECISIONS.md](DECISIONS.md) for scope and trade-offs.

On Windows, run the full suite from Git Bash with Node 22 in Docker so the checker can kill Unix process groups. From the repository root with the Compose services running, use:

```bash
export MSYS_NO_PATHCONV=1
set -o pipefail
mkdir -p .check-logs
network=$(docker inspect "$(docker compose ps -q mongo)" --format '{{range $name, $details := .NetworkSettings.Networks}}{{$name}}{{end}}')
git archive --format=tar HEAD | docker run --rm -i --network "$network" -p 4000:4000 \
  -v "$(pwd -W)/.check-logs:/results" \
  -e SB_LOG_DIR=/results/check \
  -e MONGO_URL=mongodb://mongo:27017/switchboard \
  -e REDIS_URL=redis://redis:6379 \
  -e PIGEON_URL=http://pigeon:4010 \
  -e OIDC_ISSUER=http://idp:4020 \
  -e PAYBOX_URL=http://paybox:4030 \
  node:22-alpine sh -ec 'mkdir /work; cd /work; tar -xf -; npm run scaffold:install; node harness/check.js --full --out /results/CHECK_REPORT.json' &&
  cp .check-logs/CHECK_REPORT.json CHECK_REPORT.json
```

The Docker command tests the committed tree at `HEAD`.
