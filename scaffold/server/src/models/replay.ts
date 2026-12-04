import { Schema, model } from 'mongoose';

export const retentionMs = 7 * 24 * 60 * 60 * 1000;

export const eventFields = {
  type: { type: String, required: true },
  contact: { type: String, required: true },
  message_id: String,
  client_ref: String,
  status: String,
  assignee: String,
  closed: Boolean,
};

export const pendingEvent = new Schema({
  ...eventFields,
  eventId: { type: String, required: true },
  activity: Date,
}, { _id: false });

const replayEvent = new Schema({
  ...eventFields,
  _id: String,
  workspace: { type: String, required: true },
  seq: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
});
replayEvent.index({ workspace: 1, seq: 1 }, { unique: true });
replayEvent.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const reservation = new Schema({
  source: { type: String, enum: ['message', 'conversation'], required: true },
  sourceId: { type: Schema.Types.ObjectId, required: true },
  event: { type: pendingEvent, required: true },
  expiresAt: { type: Date, required: true },
}, { _id: false });

const replayState = new Schema({
  _id: String,
  seq: { type: Number, required: true },
  floor: { type: Number, required: true },
  generation: { type: Number, required: true },
  pending: { type: reservation, default: null },
});

export const ReplayEvent = model('ReplayEvent', replayEvent);
export const ReplayState = model('ReplayState', replayState);
