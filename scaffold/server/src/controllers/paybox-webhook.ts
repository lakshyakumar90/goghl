import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { route } from '../middleware/async-route.js';
import { refreshByWebhook } from '../services/billing.js';

export const payboxWebhook = route(async (req, res) => {
  const signature = /^t=(\d{1,13}),v1=([a-f0-9]{64})$/i.exec(req.get('x-paybox-signature') ?? '');
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!signature || Math.abs(Math.floor(Date.now() / 1000) - Number(signature[1])) > 300) return res.sendStatus(401);
  const expected = createHmac('sha256', config.paybox.webhookSecret).update(signature[1] + '.').update(raw).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature[2], 'hex'))) return res.sendStatus(401);

  let event;
  try {
    event = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.sendStatus(400);
  }
  if (typeof event?.type !== 'string') return res.sendStatus(400);
  const object = event.data?.object;
  const id = event.type.startsWith('customer.subscription.') ? object?.id
    : event.type.startsWith('invoice.') ? object?.subscription : undefined;
  if (typeof id === 'string') await refreshByWebhook(id);
  return res.sendStatus(204);
});
