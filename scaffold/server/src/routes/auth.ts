import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { route } from '../middleware/async-route.js';
import { redis } from '../redis.js';

export interface Identity {
  sub: string;
  workspaces: { id: string; role: 'admin' | 'agent' }[];
}

const random = () => randomBytes(32).toString('base64url');
const issuer = config.oidc.issuer.replace(/\/$/, '');
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: new URL(config.oidc.redirectUri).protocol === 'https:',
  path: '/',
};
function cookie(header: string | undefined, name: string) {
  const prefix = name + '=';
  return header?.split(';').map((pair) => pair.trim()).find((pair) => pair.startsWith(prefix))?.slice(prefix.length);
}
export async function identity(header: string | undefined): Promise<Identity | null> {
  const token = cookie(header, 'sb_session');
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const stored = await redis.get('switchboard:session:' + token);
  return stored ? JSON.parse(stored) : null;
}
export const isMember = (user: Identity, workspace: unknown) => user.workspaces.some(({ id }) => id === workspace);

export const auth = Router();
auth.get('/login', route(async (_req, res) => {
  const state = random();
  const verifier = random();
  await redis.set('switchboard:login:' + state, verifier, 'EX', 600, 'NX');
  const authorize = new URL(issuer + '/authorize');
  authorize.search = new URLSearchParams({
    client_id: config.oidc.clientId,
    redirect_uri: config.oidc.redirectUri,
    response_type: 'code',
    scope: 'openid profile email',
    state,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }).toString();
  res.cookie('sb_login', state, { ...cookieOptions, maxAge: 600000 }).redirect(authorize.href);
}));
auth.get('/callback', route(async (req, res) => {
  const { code, state } = req.query;
  if (typeof code !== 'string' || typeof state !== 'string' || !/^[\w-]{43}$/.test(state)
    || state !== cookie(req.headers.cookie, 'sb_login')) return res.sendStatus(400);
  const verifier = await redis.getdel('switchboard:login:' + state);
  if (!verifier) return res.sendStatus(400);

  const token = await fetch(issuer + '/token', {
    method: 'POST',
    signal: AbortSignal.timeout(3500),
    body: new URLSearchParams({
      grant_type: 'authorization_code', code, code_verifier: verifier,
      client_id: config.oidc.clientId, client_secret: config.oidc.clientSecret,
      redirect_uri: config.oidc.redirectUri,
    }),
  });
  if (!token.ok) return res.sendStatus(token.status >= 500 ? 502 : 400);
  const { access_token: accessToken } = await token.json();
  const profile = await fetch(issuer + '/userinfo', {
    headers: { Authorization: 'Bearer ' + accessToken },
    signal: AbortSignal.timeout(3500),
  });
  if (!profile.ok) return res.sendStatus(502);
  const { sub, workspaces } = await profile.json() as Identity;
  if (typeof sub !== 'string' || !Array.isArray(workspaces)) return res.sendStatus(502);
  const session = random();
  await redis.set('switchboard:session:' + session, JSON.stringify({
    sub, workspaces: workspaces.filter(({ id, role }) => typeof id === 'string' && ['admin', 'agent'].includes(role)),
  }), 'EX', 28800, 'NX');
  return res.clearCookie('sb_login', cookieOptions)
    .cookie('sb_session', session, { ...cookieOptions, maxAge: 28800000 })
    .redirect(config.webOrigin);
}));
