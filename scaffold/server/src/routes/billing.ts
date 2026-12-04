import { Router, type Request } from 'express';
import { config } from '../config.js';
import { route } from '../middleware/async-route.js';
import { billingAction, billingView } from '../services/billing.js';
import { knownWorkspace } from '../services/inbox.js';
import type { Identity } from './auth.js';

export const billing = Router();
billing.use((req, res, next) => {
  const workspace = req.query.workspace;
  if (!knownWorkspace(workspace)) return res.sendStatus(400);
  const user: Identity = res.locals.user;
  if (!user.workspaces.some(({ id, role }) => id === workspace && role === 'admin')) return res.sendStatus(403);
  res.locals.workspace = workspace;
  next();
});

billing.get('/', route(async (_req, res) => res.json({
  ...await billingView(res.locals.workspace),
  token_url: new URL('/v1/tokens', config.paybox.url).href,
  publishable_key: config.paybox.publishableKey,
})));

export function billingMutation(kind: 'subscribe' | 'seats', workspaceFrom: (req: Request) => unknown) {
  return route(async (req, res) => {
    const workspace = workspaceFrom(req);
    const { seats, token } = req.body ?? {};
    const key = req.get('Idempotency-Key');
    if (!knownWorkspace(workspace) || !Number.isSafeInteger(seats) || seats < 1 || seats > 10000 ||
      (kind === 'subscribe' && (typeof token !== 'string' || !/^tok_[a-z0-9]{1,100}$/i.test(token))) ||
      (key !== undefined && !/^[\w-]{1,128}$/.test(key))) return res.sendStatus(400);
    const result = await billingAction(workspace, kind, seats, kind === 'subscribe' ? token : undefined, key);
    return res.status(result.status).json(result.view);
  });
}

billing.post('/subscribe', billingMutation('subscribe', (req) => req.query.workspace));
billing.post('/seats', billingMutation('seats', (req) => req.query.workspace));
