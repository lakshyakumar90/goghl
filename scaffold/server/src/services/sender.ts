import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { config } from '../config.js';
import { Message } from '../models/inbox.js';
import { redis } from '../redis.js';
import { allowsSending } from './billing.js';
import { setStatus, workspaces } from './inbox.js';

export const senderKeys = (workspace: string) => ({
  lock: 'switchboard:sender:lock:' + workspace,
  cooldown: 'switchboard:sender:cooldown:' + workspace,
});

async function sendNext(workspace: string) {
  const { lock, cooldown } = senderKeys(workspace);
  const owner = randomUUID();
  if (!await redis.set(lock, owner, 'PX', 9000, 'NX')) return;
  try {
    if (await redis.exists(cooldown)) return;
    const message = await Message.findOneAndUpdate(
      { workspace, kind: 'outbound', status: 'queued', nextAttempt: { $lte: new Date() } },
      { $inc: { attempts: 1 }, $set: { nextAttempt: new Date(Date.now() + 7000) } },
      { sort: { nextAttempt: 1 }, returnDocument: 'after' },
    );
    if (!message || !await allowsSending(workspace)) return;

    const key = createHash('sha256').update(JSON.stringify([workspace, message.ref])).digest('hex');
    const response = await fetch(new URL('/v1/messages', config.pigeon.url), {
      method: 'POST',
      signal: AbortSignal.timeout(3500),
      headers: {
        Authorization: 'Bearer ' + config.pigeon.apiKeys[workspace],
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify({ to: message.contact, text: message.text, client_ref: message.ref }),
    }).catch(() => null);

    let wait = 260;
    if (response?.ok) {
      await setStatus(workspace, message.ref, 'sent');
    } else if (response?.status === 429) {
      const header = response.headers.get('retry-after');
      const seconds = Number(header);
      wait = Math.max(260, header && Number.isFinite(seconds)
        ? Math.ceil(seconds * 1000)
        : (Date.parse(header ?? '') - Date.now()) || 1000);
    } else if (response?.status === 503) {
      wait = 1000;
    }
    await redis.set(cooldown, '1', 'PX', wait);
    await Message.updateOne({ _id: message._id, status: 'queued', attempts: message.attempts },
      { $set: { nextAttempt: new Date(Date.now() + Math.max(wait, response?.status === 429 ? 0 : 1500)) } });
    await response?.body?.cancel();
  } finally {
    await redis.eval(
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0",
      1, lock, owner,
    );
  }
}

export const runSender = (signal: AbortSignal) => Promise.all(workspaces.map(async (workspace) => {
  while (!signal.aborted) {
    try {
      await sendNext(workspace);
    } catch (error) {
      console.error('Pigeon worker:', error);
    }
    await delay(80);
  }
}));
