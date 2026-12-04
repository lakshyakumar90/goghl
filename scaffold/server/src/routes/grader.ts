import { Router, json } from 'express';
import { config } from '../config.js';
import { route } from '../middleware/async-route.js';
import { Conversation, Message } from '../models/inbox.js';
import { redis } from '../redis.js';
import { claim, knownWorkspace, reply, snapshot, workspaces } from '../services/inbox.js';
import { resetReplay } from '../services/replay.js';
import { senderKeys } from '../services/sender.js';

export const grader = Router();
grader.use((req, res, next) => {
  if (req.get('x-grader-token') !== config.graderToken) return res.sendStatus(401);
  next();
});
grader.use(json());
grader.post('/reset', route(async (_req, res) => {
  await Promise.all([Conversation.deleteMany({}), Message.deleteMany({})]);
  await resetReplay();
  await redis.del(...workspaces.map((workspace) => senderKeys(workspace).cooldown));
  res.sendStatus(200);
}));
grader.get('/snapshot', route(async (_req, res) => res.json(await snapshot())));
grader.post('/reply', route(async (req, res) => {
  const { workspace, contact, text, client_ref: ref } = req.body ?? {};
  if (!knownWorkspace(workspace) || ![contact, text, ref].every(nonempty)) return res.sendStatus(400);
  await reply(workspace, contact, ref, text);
  return res.sendStatus(202);
}));
grader.post('/claim', route(async (req, res) => {
  const { workspace, contact, agent } = req.body ?? {};
  if (!knownWorkspace(workspace) || ![contact, agent].every(nonempty)) return res.sendStatus(400);
  return res.sendStatus(await claim(workspace, contact, agent) ? 200 : 409);
}));
export const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
