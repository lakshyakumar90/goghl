# Switchboard

## Run from a clean clone

Use Node.js 22 and Docker with Compose. From the repository root:

```sh
npm run up
npm run scaffold:install
npm run scaffold:server
```

Keep the backend running on port 4000. In a second terminal at the repository root:

```sh
npm run scaffold:web
```

Open `http://localhost:5173` and choose **Sign in**. The development IdP lets you pick a test user. Ben belongs to Acme, and Eli can switch between Acme and Globex. Run `npm run inbound` from another terminal to have Pigeon create a conversation.

The defaults work without an environment file. Copy `.env.example` to `.env` to override settings. For local browser login, use the hostname configured in `WEB_ORIGIN` and `OIDC_REDIRECT_URI`. The frontend proxies API, login, and WebSocket requests to port 4000.

## Build and preview

```sh
npm --prefix scaffold/web run typecheck
npm --prefix scaffold/web run build
npm --prefix scaffold/web run preview
```

The build writes `scaffold/web/dist`. Stop the Vite development server before starting the preview on port 5173. Keep the backend and Docker services running. For deployment, serve the built files and proxy `/api`, `/auth`, `/healthz`, and `/ws` to the backend on the same origin, with WebSocket upgrades enabled for `/ws`.

## Backend and assessment

```sh
npm --prefix scaffold/server run typecheck
npm run doctor
```

The assessment harness starts its own backend and clears application data. Stop the development backend before running `node harness/check.js --levels 1`. On Windows, run it from Git Bash so the harness can find `sh`. The crash levels require a runtime that supports Unix process-group signals.

## Billing simulator

Open **Billing** as a workspace admin. Asha is an Acme admin and Chloe is a Globex admin. Use the Paybox test cards in `PAYBOX.md` and the simulator on port 4030. Card details go directly from the browser to Paybox. Switchboard receives the one-time token.

For the bank-approval card, open **Approve payment at your bank**, approve in the Paybox tab, and return to Switchboard. Billing refreshes automatically. The simulator clock controls renewals and retry dates.
