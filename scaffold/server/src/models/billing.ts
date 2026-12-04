import { Schema, model } from 'mongoose';

const billingStatus = ['none', 'incomplete', 'active', 'past_due', 'canceled'] as const;
export type BillingStatus = typeof billingStatus[number];

const operation = new Schema({
  key: { type: String, required: true },
  kind: { type: String, enum: ['subscribe', 'seats'], required: true },
  seats: { type: Number, required: true },
  token: String,
  outcome: Number,
}, { _id: false });

const workspaceBilling = new Schema({
  _id: String,
  customerKey: { type: String, required: true },
  customerId: String,
  subscriptionId: String,
  status: { type: String, enum: billingStatus, required: true, default: 'none' },
  seats: { type: Number, required: true, default: 0 },
  actionUrl: String,
  paymentError: String,
  pending: { type: operation, default: null },
});
workspaceBilling.index({ subscriptionId: 1 }, { unique: true, sparse: true });

const receipt = new Schema({
  _id: String,
  workspace: { type: String, required: true },
  outcome: { type: Number, required: true },
});

export const Billing = model('Billing', workspaceBilling);
export const BillingReceipt = model('BillingReceipt', receipt);
