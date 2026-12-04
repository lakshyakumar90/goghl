# Switchboard

From a clean clone, use Node.js 22 and Docker with Compose. Run these commands from the repository root.

```sh
npm run up
npm run doctor
npm run scaffold:install
npm run scaffold:server
```

The backend listens on port 4000 by default. Copy `.env.example` to `.env` to override the development defaults. Run `npm run scaffold:web` in another terminal to launch the Vite scaffold on port 5173.

Type-check the backend with `npm --prefix scaffold/server run typecheck`. The assessment harness starts its own backend and clears application data. Stop the development server before running `npm run check`.
