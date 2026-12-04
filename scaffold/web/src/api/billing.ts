import { ApiError } from './inbox';

export interface BillingView {
  status: 'none' | 'incomplete' | 'active' | 'past_due' | 'canceled';
  seats: number;
  can_send: boolean;
  action_url?: string;
  payment_error?: string;
}
export interface BillingSettings extends BillingView {
  token_url: string;
  publishable_key: string;
}

const url = (workspace: string, action = '') =>
  '/api/billing' + action + '?' + new URLSearchParams({ workspace });

export async function loadBilling(workspace: string, signal: AbortSignal): Promise<BillingSettings> {
  const response = await fetch(url(workspace), { signal });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export async function tokenizeCard(settings: BillingSettings, form: FormData): Promise<string> {
  const response = await fetch(settings.token_url, {
    method: 'POST',
    signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + settings.publishable_key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      card: {
        number: form.get('number'),
        exp_month: Number(form.get('month')),
        exp_year: Number(form.get('year')),
        cvc: form.get('cvc'),
      },
    }),
  });
  if (!response.ok) throw new Error('Paybox could not tokenize the card.');
  const { id } = await response.json();
  if (typeof id !== 'string') throw new Error('Paybox did not return a card token.');
  return id;
}

export async function updateBilling(workspace: string, seats: number, key: string, token?: string) {
  const response = await fetch(url(workspace, token ? '/subscribe' : '/seats'), {
    method: 'POST',
    signal: AbortSignal.timeout(9000),
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ seats, token }),
  });
  if (!response.ok && response.status !== 402) throw new ApiError(response.status);
  return response.ok;
}
