import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { config } from '../config.js';
import { Billing, BillingReceipt, type BillingStatus } from '../models/billing.js';
import { redis } from '../redis.js';
import { workspaces } from './inbox.js';

interface Subscription {
  id: string;
  status: Exclude<BillingStatus, 'none'>;
  quantity: number;
  latest_invoice?: {
    payment?: { status: string; next_action?: { url: string }; error?: { code: string } };
  };
}

export interface BillingView {
  status: BillingStatus;
  seats: number;
  can_send: boolean;
  action_url?: string;
  payment_error?: string;
}

class PayboxError extends Error {
  constructor(readonly status: number) { super('Paybox returned ' + status); }
}

const providerId = (id: string) => /^[a-z]+_[a-zA-Z0-9]+$/.test(id);
const digest = (values: unknown[]) => createHash('sha256').update(JSON.stringify(values)).digest('hex');

async function paybox<T>(path: string, method = 'GET', body?: object, key?: string): Promise<T> {
  const response = await fetch(new URL('/v1/' + path, config.paybox.url), {
    method,
    signal: AbortSignal.timeout(3000),
    headers: {
      Authorization: 'Bearer ' + config.paybox.secretKey,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new PayboxError(response.status);
  }
  return response.json() as Promise<T>;
}

const canSend = (status: BillingStatus) => status === 'none' || status === 'active' || status === 'past_due';

export async function billingView(workspace: string): Promise<BillingView> {
  const row = await Billing.findById(workspace).select('status seats actionUrl paymentError').lean();
  const status = row?.status ?? 'none';
  return {
    status, seats: row?.seats ?? 0, can_send: canSend(status),
    action_url: row?.actionUrl ?? undefined, payment_error: row?.paymentError ?? undefined,
  };
}

export async function allowsSending(workspace: string) {
  return !await Billing.exists({ _id: workspace, status: { $in: ['incomplete', 'canceled'] } });
}

const lockKey = (workspace: string) => 'switchboard:billing:lock:' + workspace;

async function coordinated<T>(workspace: string, action: () => Promise<T>): Promise<T | undefined> {
  const key = lockKey(workspace);
  const owner = randomUUID();
  if (!await redis.set(key, owner, 'PX', 25000, 'NX')) return undefined;
  try {
    return await action();
  } finally {
    await redis.eval(
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0",
      1, key, owner,
    );
  }
}

function subscriptionFields(subscription: Subscription) {
  const payment = subscription.latest_invoice?.payment;
  const candidate = payment?.next_action?.url;
  const actionUrl = payment?.status === 'requires_action' && candidate && /^https?:\/\//i.test(candidate) ? candidate : null;
  return {
    subscriptionId: subscription.id, status: subscription.status, seats: subscription.quantity,
    actionUrl, paymentError: payment?.status === 'failed' ? payment.error?.code ?? 'payment_failed' : null,
  };
}

async function refreshSubscription(workspace: string, id: string) {
  const subscription = await paybox<Subscription>('subscriptions/' + id);
  await Billing.updateOne({ _id: workspace, subscriptionId: id }, { $set: subscriptionFields(subscription) });
  return subscription;
}

export async function refreshByWebhook(id: string) {
  if (!providerId(id)) return;
  const row = await Billing.findOne({ subscriptionId: id }).select('_id').lean();
  if (!row?._id) return;
  // A busy worker or failed request is recovered by periodic reconciliation.
  await coordinated(row._id, async () => refreshSubscription(row._id!, id));
}

async function complete(workspace: string, key: string, outcome: number, subscription?: Subscription) {
  await Billing.updateOne({ _id: workspace, 'pending.key': key, 'pending.outcome': { $exists: false } }, {
    $set: {
      ...(subscription ? subscriptionFields(subscription) : {}),
      'pending.outcome': outcome,
    },
    $unset: { 'pending.token': 1 },
  });
}

async function processBilling(workspace: string) {
  const row = await Billing.findById(workspace).lean();
  if (!row?.pending) return;
  const { key, kind, seats, token, outcome } = row.pending;
  if (outcome !== undefined) {
    await BillingReceipt.updateOne({ _id: key }, { $setOnInsert: { workspace, outcome } }, { upsert: true });
    await Billing.updateOne({ _id: workspace, 'pending.key': key }, { $set: { pending: null } });
    return;
  }

  if (await BillingReceipt.exists({ _id: key })) {
    await Billing.updateOne({ _id: workspace, 'pending.key': key }, { $set: { pending: null } });
    return;
  }

  try {
    let current = row.subscriptionId ? await refreshSubscription(workspace, row.subscriptionId) : undefined;
    if (kind === 'seats') {
      if (!current || !['active', 'past_due'].includes(current.status)) {
        await complete(workspace, key, 402);
        return;
      }
      if (current.quantity !== seats) {
        // The final GET sees the current state even if the POST returned a cached response.
        await paybox('subscriptions/' + current.id, 'POST', { quantity: seats }, key);
        current = await refreshSubscription(workspace, current.id);
      }
      await complete(workspace, key, current.quantity === seats ? 200 : 402, current);
      return;
    }
    if (current && (current.status === 'active' || current.status === 'past_due' ||
      (current.status === 'incomplete' && current.latest_invoice?.payment?.status === 'requires_action'))) {
      await complete(workspace, key, current.status === 'active' ? 200 : 402, current);
      return;
    }

    let customer = row.customerId;
    if (!customer) {
      const created = await paybox<{ id: string }>('customers', 'POST', {
        name: workspace, metadata: { workspace },
      }, row.customerKey);
      customer = created.id;
      await Billing.updateOne({ _id: workspace, 'pending.key': key }, { $set: { customerId: customer } });
    }
    await paybox('customers/' + customer + '/payment_method', 'POST', { token }, key);
    if (current?.status === 'incomplete') await paybox('subscriptions/' + current.id, 'DELETE');
    const created = await paybox<Subscription>('subscriptions', 'POST', {
      customer, price: 'price_seat_monthly', quantity: seats,
    }, key);
    // Keep the old subscription pointer until the operation and new state commit together.
    const latest = await paybox<Subscription>('subscriptions/' + created.id);
    await complete(workspace, key, latest.status === 'active' ? 200 : 402, latest);
  } catch (error) {
    if (!(error instanceof PayboxError) || ![400, 402, 404].includes(error.status)) throw error;
    await complete(workspace, key, 402);
  }
}

export async function billingAction(workspace: string, kind: 'subscribe' | 'seats', seats: number, token?: string, requestKey?: string) {
  await Billing.updateOne({ _id: workspace }, { $setOnInsert: { customerKey: 'customer-' + randomUUID() } }, { upsert: true });
  const deadline = Date.now() + 6500;
  let key: string | undefined;
  while (Date.now() < deadline) {
    const row = await Billing.findById(workspace).select('seats status pending.key').lean().orFail();
    key ??= digest([workspace, kind, kind === 'subscribe' ? token : requestKey ?? randomUUID()]);
    const receipt = await BillingReceipt.findById(key).lean();
    if (receipt) {
      const view = await billingView(workspace);
      return { status: kind === 'subscribe' ? (view.status === 'active' ? 200 : 402) : receipt.outcome, view };
    }
    if (!row.pending) {
      if (kind === 'seats' && row.seats === seats && (row.status === 'active' || row.status === 'past_due')) {
        await BillingReceipt.updateOne({ _id: key }, { $setOnInsert: { workspace, outcome: 200 } }, { upsert: true });
        return { status: 200, view: await billingView(workspace) };
      }
      await Billing.updateOne({ _id: workspace, pending: null }, {
        $set: { pending: { kind, seats, token, key } },
      });
    }
    await delay(120);
  }
  return { status: 503, view: await billingView(workspace) };
}

export const runBilling = (signal: AbortSignal) => Promise.all(workspaces.map(async (workspace) => {
  let reconcileAt = 0;
  while (!signal.aborted) {
    try {
      const row = await Billing.findById(workspace).select('subscriptionId pending.key').lean();
      if (row?.pending) await coordinated(workspace, () => processBilling(workspace));
      else if (row?.subscriptionId && Date.now() >= reconcileAt) {
        const id = row.subscriptionId;
        await coordinated(workspace, async () => refreshSubscription(workspace, id));
        reconcileAt = Date.now() + 2000;
      }
    } catch (error) {
      console.error('Billing worker:', error instanceof Error ? error.message : 'unknown error');
      await delay(1000);
    }
    await delay(150);
  }
}));
