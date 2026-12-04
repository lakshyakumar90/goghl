import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { route } from '../middleware/async-route.js';
import { knownWorkspace, receive, setStatus } from '../services/inbox.js';

export const webhook = route(async (req, res) => {
  const signature = /^t=(\d{1,13}),v1=([a-f0-9]{64})$/i.exec(req.get('x-pigeon-signature') ?? '');
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!signature || Math.abs(Date.now() / 1000 - Number(signature[1])) > 300) return res.sendStatus(401);
  const expected = createHmac('sha256', config.pigeon.webhookSecret).update(signature[1] + '.').update(raw).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature[2], 'hex'))) return res.sendStatus(401);

  let event;
  try {
    event = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.sendStatus(400);
  }
  if (!event || typeof event.type !== 'string' || typeof event.workspace !== 'string') return res.sendStatus(400);
  if (!knownWorkspace(event.workspace)) return res.sendStatus(204);
  const { data, workspace } = event;
  if (event.type === 'message.inbound') {
    const occurredAt = new Date(event.occurred_at);
    if (!data || typeof data.from !== 'string' || !data.from || typeof data.text !== 'string'
      || typeof data.message_id !== 'string' || !data.message_id || !Number.isFinite(occurredAt.getTime())) return res.sendStatus(400);
    await receive(workspace, data.from, data.message_id, data.text, occurredAt);
  }
  if (event.type === 'message.status') {
    if (!data || typeof data.client_ref !== 'string' || !['sent', 'delivered', 'failed'].includes(data.status)) return res.sendStatus(400);
    await setStatus(workspace, data.client_ref, data.status);
  }
  return res.sendStatus(204);
});
