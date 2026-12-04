import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { Conversation, Message } from '../models/inbox.js';

export const workspaces = Object.keys(config.pigeon.apiKeys);
export const knownWorkspace = (value: unknown): value is string =>
  typeof value === 'string' && Object.hasOwn(config.pigeon.apiKeys, value);

function event(type: string, contact: string, fields: Record<string, string | boolean | Date>) {
  return { eventId: randomUUID(), type, contact, ...fields };
}

export async function touch(workspace: string, contact: string, activity: Date) {
  await Conversation.updateOne({ workspace, contact }, { $max: { activity } }, { upsert: true });
}

export async function receive(workspace: string, contact: string, ref: string, text: string, occurredAt: Date) {
  await Message.updateOne({ workspace, kind: 'inbound', ref }, {
    $setOnInsert: {
      contact, text, occurredAt,
      outbox: [event('message.inbound', contact, { message_id: ref, activity: occurredAt })],
    },
  }, { upsert: true });
}

export async function reply(workspace: string, contact: string, ref: string, text: string) {
  const now = new Date();
  const stored = await Message.findOneAndUpdate({ workspace, kind: 'outbound', ref }, {
    $setOnInsert: {
      contact, text, occurredAt: now, status: 'queued', nextAttempt: now,
      outbox: [event('message.outbound', contact, { client_ref: ref, activity: now })],
    },
  }, { upsert: true, returnDocument: 'after' }).orFail();
  await touch(workspace, stored.contact, stored.occurredAt);
}

export async function claim(workspace: string, contact: string, agent: string) {
  try {
    await Conversation.updateOne({ workspace, contact, assignee: null }, {
      $set: { assignee: agent },
      $setOnInsert: { activity: new Date() },
      $push: { outbox: event('conversation.assigned', contact, { assignee: agent }) },
    }, { upsert: true });
    return true;
  } catch (error) {
    // An already claimed contact blocks the upsert through the unique contact index.
    if (!(error instanceof Error) || !('code' in error) || error.code !== 11000) throw error;
    return Boolean(await Conversation.exists({ workspace, contact, assignee: agent }));
  }
}

export async function setClosed(workspace: string, contact: string, closed: boolean) {
  const result = await Conversation.updateOne({ workspace, contact, closed: { $ne: closed } }, {
    $set: { closed },
    $push: { outbox: event('conversation.state', contact, { closed }) },
  });
  return result.modifiedCount > 0 || Boolean(await Conversation.exists({ workspace, contact }));
}

export async function setStatus(workspace: string, ref: string, status: 'sent' | 'delivered' | 'failed') {
  const previous: ('queued' | 'sent')[] = status === 'sent' ? ['queued'] : ['queued', 'sent'];
  const filter = { workspace, kind: 'outbound' as const, ref, status: { $in: previous } };
  const message = await Message.findOne(filter).select('contact').lean();
  if (!message) return;
  await Message.updateOne({ ...filter, _id: message._id }, {
    $set: { status },
    $unset: { nextAttempt: 1 },
    $push: { outbox: event('message.status', message.contact, { client_ref: ref, status }) },
  });
}

export async function snapshot() {
  const [conversations, messages] = await Promise.all([
    Conversation.find().lean(),
    Message.find().sort({ occurredAt: 1, ref: 1 }).lean(),
  ]);
  const result = Object.fromEntries(workspaces.map((workspace) => [workspace, {
    contacts: Object.create(null) as Record<string, { inbound: string[]; assignee: string | null }>,
    outbound: Object.create(null) as Record<string, string>,
  }]));
  for (const row of conversations) result[row.workspace].contacts[row.contact] = { inbound: [], assignee: row.assignee ?? null };
  for (const row of messages) {
    const workspace = result[row.workspace];
    if (row.kind === 'outbound') workspace.outbound[row.ref] = row.status ?? 'queued';
    else (workspace.contacts[row.contact] ??= { inbound: [], assignee: null }).inbound.push(row.ref);
  }
  return { workspaces: result };
}
