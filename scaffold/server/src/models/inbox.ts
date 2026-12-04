import { Schema, model } from 'mongoose';

const conversation = new Schema({
  workspace: { type: String, required: true },
  contact: { type: String, required: true },
  assignee: { type: String, default: null },
  closed: { type: Boolean, default: false },
  activity: { type: Date, required: true },
});
conversation.index({ workspace: 1, contact: 1 }, { unique: true });
conversation.index({ workspace: 1, activity: -1, _id: -1 });

const message = new Schema({
  workspace: { type: String, required: true },
  contact: { type: String, required: true },
  kind: { type: String, enum: ['inbound', 'outbound'], required: true },
  ref: { type: String, required: true },
  text: { type: String, required: true },
  occurredAt: { type: Date, required: true },
  status: { type: String, enum: ['queued', 'sent', 'delivered', 'failed'] },
  nextAttempt: Date,
  attempts: { type: Number, default: 0 },
});
message.index({ workspace: 1, kind: 1, ref: 1 }, { unique: true });
message.index({ workspace: 1, contact: 1, occurredAt: 1, ref: 1 });
message.index({ workspace: 1, status: 1, nextAttempt: 1 });

const event = new Schema({
  seq: Number,
  type: String,
  contact: String,
  message_id: String,
  client_ref: String,
  status: String,
  assignee: String,
  closed: Boolean,
}, { _id: false });
const stream = new Schema({
  _id: String,
  seq: { type: Number, default: 0 },
  events: [event],
});
export const Conversation = model('Conversation', conversation);
export const Message = model('Message', message);
export const Stream = model('Stream', stream);
