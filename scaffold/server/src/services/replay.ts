import mongoose from 'mongoose';
import { setTimeout as delay } from 'node:timers/promises';
import { Conversation, Message } from '../models/inbox.js';
import { ReplayEvent, ReplayState, retentionMs } from '../models/replay.js';
import { touch, workspaces } from './inbox.js';

export async function initializeReplay() {
  const legacy = mongoose.connection.collection<{ _id: string; seq: number; events?: { seq: number; type: string; contact: string }[] }>('streams');
  for (const workspace of workspaces) {
    if (await ReplayState.exists({ _id: workspace })) {
      await legacy.updateOne({ _id: workspace, events: { $exists: true } }, { $unset: { events: '' } });
      continue;
    }
    const old = await legacy.findOne({ _id: workspace });
    const expiresAt = new Date(Date.now() + retentionMs);
    // Preserve existing cursors. Retried or concurrent migration writes use the same IDs.
    for (let offset = 0; offset < (old?.events?.length ?? 0); offset += 500) {
      const batch = old?.events?.slice(offset, offset + 500) ?? [];
      await ReplayEvent.bulkWrite(batch.map((frame) => ({
        updateOne: {
          filter: { _id: 'legacy:' + workspace + ':' + frame.seq },
          update: { $setOnInsert: { ...frame, workspace, expiresAt } },
          upsert: true,
        },
      })));
    }
    await ReplayState.updateOne({ _id: workspace }, {
      $setOnInsert: { seq: old?.seq ?? 0, floor: 0, generation: 0, pending: null },
    }, { upsert: true });
    if (old?.events) await legacy.updateOne({ _id: workspace, seq: old.seq }, { $unset: { events: '' } });
  }
}

export async function projectOne(workspace: string) {
  const state = await ReplayState.findById(workspace).lean().orFail();
  const checkpoint = { _id: workspace, seq: state.seq, generation: state.generation };
  let pending = state.pending;
  if (!pending) {
    const filter = { workspace, 'outbox.0': { $exists: true } };
    const [message, conversation] = await Promise.all([
      Message.findOne(filter).sort({ _id: 1 }).schemaLevelProjections(false).select('outbox').lean(),
      Conversation.findOne(filter).sort({ _id: 1 }).schemaLevelProjections(false).select('outbox').lean(),
    ]);
    const source = conversation && (!message || state.seq % 2 === 0) ? 'conversation' : 'message';
    const row = source === 'conversation' ? conversation : message;
    const frame = row?.outbox?.[0];
    if (!row || !frame) return false;
    const reserved = await ReplayState.findOneAndUpdate({ ...checkpoint, pending: null }, {
      $set: { pending: { source, sourceId: row._id, event: frame, expiresAt: new Date(Date.now() + retentionMs) } },
    }, { returnDocument: 'after' }).lean();
    if (!reserved?.pending) return true;
    pending = reserved.pending;
  }

  const { eventId, activity, ...frame } = pending.event;
  const seq = state.seq + 1;
  const sourceFilter = { _id: pending.sourceId, 'outbox.eventId': eventId };
  // A message can be stored before its conversation activity is updated.
  if (activity && await Message.exists(sourceFilter)) await touch(workspace, frame.contact, activity);

  // Only committed sequence numbers are read by sockets. The reservation
  // survives a crash at any step, and all workers reuse its event ID and seq.
  await ReplayEvent.updateOne({ _id: eventId }, {
    $setOnInsert: { ...frame, workspace, seq, expiresAt: pending.expiresAt },
  }, { upsert: true });
  const pull = { $pull: { outbox: { eventId } } };
  if (pending.source === 'message') await Message.updateOne(sourceFilter, pull);
  else await Conversation.updateOne(sourceFilter, pull);
  await ReplayState.updateOne({ ...checkpoint, 'pending.event.eventId': eventId }, {
    $set: { pending: null, seq },
  });
  return true;
}

export const runReplay = (signal: AbortSignal) => Promise.all(workspaces.map(async (workspace) => {
  while (!signal.aborted) {
    try {
      if (await projectOne(workspace)) continue;
    } catch (error) {
      console.error('Replay projection:', error);
    }
    await delay(80);
  }
}));

export async function resetReplay() {
  // Fence reservations from before the reset without reusing cursors.
  await ReplayState.updateMany({}, [
    { $set: { seq: { $add: ['$seq', 1] }, pending: null, generation: { $add: ['$generation', 1] } } },
    { $set: { floor: '$seq' } },
  ], { updatePipeline: true });
  const states = await ReplayState.find().lean();
  await Promise.all(states.map(({ _id, floor }) => ReplayEvent.deleteMany({ workspace: _id, seq: { $lte: floor } })));
}
