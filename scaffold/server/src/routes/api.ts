import { Router } from 'express';
import { route } from '../middleware/async-route.js';
import { Conversation, Message } from '../models/inbox.js';
import { claim, reply } from '../services/inbox.js';
import { identity, isMember, type Identity } from './auth.js';
import { nonempty } from './grader.js';

export const api = Router();
api.use(route(async (req, res, next) => {
  const user = await identity(req.headers.cookie);
  if (!user) return res.sendStatus(401);
  res.locals.user = user;
  next();
}));
api.get('/me', (_req, res) => res.json(res.locals.user));
api.use('/conversations', route(async (req, res, next) => {
  const { workspace } = req.query;
  if (typeof workspace !== 'string') return res.sendStatus(400);
  if (!isMember(res.locals.user as Identity, workspace)) return res.sendStatus(403);
  res.locals.workspace = workspace;
  next();
}));
api.get('/conversations', route(async (req, res) => {
  const { workspace } = res.locals;
  const page = Number(req.query.page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return res.sendStatus(400);
  const rows = await Conversation.find({ workspace }).sort({ activity: -1, _id: -1 }).skip((page - 1) * 30).limit(31).lean();
  return res.json({ conversations: rows.slice(0, 30), nextPage: rows.length > 30 ? page + 1 : null });
}));
api.get('/conversations/:contact/messages', route(async (req, res) => {
  const rows = await Message.find({ workspace: res.locals.workspace, contact: req.params.contact })
    .sort({ occurredAt: 1, ref: 1 }).select('kind ref text occurredAt status').lean();
  return res.json({ messages: rows });
}));
api.post('/conversations/:contact/reply', route(async (req, res) => {
  const { text, client_ref: ref } = req.body ?? {};
  if (!nonempty(text) || !nonempty(ref)) return res.sendStatus(400);
  await reply(res.locals.workspace, req.params.contact, ref, text);
  return res.sendStatus(202);
}));
api.post('/conversations/:contact/claim', route(async (req, res) =>
  res.sendStatus(await claim(res.locals.workspace, req.params.contact, res.locals.user.sub) ? 200 : 409)));
api.put('/conversations/:contact/state', route(async (req, res) => {
  const { closed } = req.body ?? {};
  if (typeof closed !== 'boolean') return res.sendStatus(400);
  const result = await Conversation.updateOne({ workspace: res.locals.workspace, contact: req.params.contact }, { $set: { closed } });
  return res.sendStatus(result.matchedCount ? 204 : 404);
}));
