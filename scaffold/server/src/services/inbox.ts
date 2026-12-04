import { config } from '../config.js';
import { Conversation, Message, Stream } from '../models/inbox.js';

export const workspaces = Object.keys(config.pigeon.apiKeys);
export const knownWorkspace = (value: unknown): value is string =>
  typeof value === 'string' && Object.hasOwn(config.pigeon.apiKeys, value);

export async function append(workspace: string, event: Record<string, string | boolean>) {
  await Stream.updateOne({ _id: workspace }, [
    { $set: { seq: { $add: [{ $ifNull: ['$seq', 0] }, 1] } } },
    { $set: { events: { $concatArrays: [
      { $ifNull: ['$events', []] },
      [{ $mergeObjects: [{ $literal: event }, { seq: '$seq' }] }],
    ] } } },
  ], { upsert: true, updatePipeline: true });
}

export async function touch(workspace: string, contact: string, activity: Date) {
  await Conversation.updateOne({ workspace, contact }, { $max: { activity } }, { upsert: true });
}

export async function receive(workspace: string, contact: string, ref: string, text: string, occurredAt: Date) {
  await touch(workspace, contact, occurredAt);
  const result = await Message.updateOne({ workspace, kind: 'inbound', ref },
    { $setOnInsert: { contact, text, occurredAt } }, { upsert: true });
  if (result.upsertedCount) await append(workspace, { type: 'message.inbound', contact, message_id: ref });
}

export async function reply(workspace: string, contact: string, ref: string, text: string) {
  const now = new Date();
  const result = await Message.updateOne({ workspace, kind: 'outbound', ref },
    { $setOnInsert: { contact, text, occurredAt: now, status: 'queued', nextAttempt: now } },
    { upsert: true });
  const stored = await Message.findOne({ workspace, kind: 'outbound', ref }).orFail();
  await touch(workspace, stored.contact, stored.occurredAt);
  if (result.upsertedCount) await append(workspace, { type: 'message.outbound', contact: stored.contact, client_ref: ref });
}

export async function claim(workspace: string, contact: string, agent: string) {
  await Conversation.updateOne({ workspace, contact },
    { $setOnInsert: { activity: new Date() } }, { upsert: true });
  const result = await Conversation.updateOne({ workspace, contact, assignee: null }, { $set: { assignee: agent } });
  if (result.modifiedCount) {
    await append(workspace, { type: 'conversation.assigned', contact, assignee: agent });
    return true;
  }
  return Boolean(await Conversation.exists({ workspace, contact, assignee: agent }));
}

export async function setClosed(workspace: string, contact: string, closed: boolean) {
  const result = await Conversation.updateOne({ workspace, contact }, { $set: { closed } });
  if (result.modifiedCount) await append(workspace, { type: 'conversation.state', contact, closed });
  return result.matchedCount > 0;
}
export async function setStatus(workspace: string, ref: string, status: 'sent' | 'delivered' | 'failed') {
  const previous: ('queued' | 'sent')[] = status === 'sent' ? ['queued'] : ['queued', 'sent'];
  const message = await Message.findOneAndUpdate(
    { workspace, kind: 'outbound', ref, status: { $in: previous } },
    { $set: { status }, $unset: { nextAttempt: 1 } },
  );
  if (message) await append(workspace, { type: 'message.status', contact: message.contact, client_ref: ref, status });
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
