import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { loadBilling, tokenizeCard, updateBilling, type BillingView } from '../api/billing';
import { ApiError } from '../api/inbox';
import { useRequest } from '../api/useRequest';
import { Feedback, RequestError } from '../components/Feedback';

const labels: Record<BillingView['status'], string> = {
  none: 'Free trial',
  incomplete: 'Payment incomplete',
  active: 'Active',
  past_due: 'Past due',
  canceled: 'Canceled',
};

export function BillingPage({ workspace }: { workspace: string }) {
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((revision) => revision + 1), []);
  const load = useCallback((signal: AbortSignal) => loadBilling(workspace, signal), [workspace]);
  const { data, error, loading } = useRequest(load, revision);
  const [draftSeats, setDraftSeats] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const attempt = useRef<{ seats: number; key: string; token?: string } | null>(null);
  const usesSavedCard = data?.status === 'active' || data?.status === 'past_due';

  useEffect(() => {
    const timer = window.setInterval(refresh, 4000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || busy || data.action_url) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const seats = Number(fields.get('seats'));
    if (!Number.isSafeInteger(seats) || seats < 1 || seats > 10000) return;
    const previousSeats = data.seats;
    setBusy(true);
    setNotice('');
    let stage = 'payment';
    try {
      if (attempt.current?.seats !== seats) {
        stage = usesSavedCard ? 'payment' : 'card';
        const token = usesSavedCard ? undefined : await tokenizeCard(data, fields);
        attempt.current = { seats, key: crypto.randomUUID(), token };
        if (token) form.reset();
      }
      stage = 'payment';
      const paid = await updateBilling(workspace, seats, attempt.current.key, attempt.current.token);
      attempt.current = null;
      if (paid) {
        setDraftSeats(null);
        setNotice(usesSavedCard && seats < previousSeats
          ? 'Seats updated. The unused amount becomes credit on your next invoice.'
          : usesSavedCard ? 'Seats updated.' : 'Subscription active.');
      } else {
        setNotice(usesSavedCard ? 'The seat change did not go through. Your saved seat count is unchanged.'
          : 'Payment is incomplete. Check the subscription status below.');
      }
    } catch (failure) {
      setNotice(failure instanceof ApiError && failure.status === 401 ? failure.message
        : stage === 'card' ? 'Paybox could not accept the card. Check the details and try again.'
        : 'The operation may still be processing. Retry with the same seat count.');
    } finally {
      setBusy(false);
      refresh();
    }
  }

  return <main className="billing-page">
    <h1>Billing</h1>
    {error !== undefined && <RequestError error={error} retry={refresh} />}
    {!data && loading && <Feedback>Loading billing…</Feedback>}
    {data && <>
      <section className="billing-summary" aria-label="Subscription">
        <h2>{labels[data.status]}</h2>
        {data.seats > 0 && <p>{data.seats} {data.seats === 1 ? 'seat' : 'seats'} · ${data.seats * 12} per month</p>}
        {data.status === 'none' && <p>Your workspace can send messages on the free trial.</p>}
        {data.status === 'past_due' && <p>The last renewal failed. Paybox will retry. Sending is available during the retry period.</p>}
        {data.status === 'canceled' && <p>Sending is paused. Subscribe again to resume. The inbox is still available.</p>}
        {data.action_url && <p><a href={data.action_url} target="_blank" rel="noreferrer">Approve payment at your bank</a>.
          Keep this tab open to see the result.</p>}
        {data.status === 'incomplete' && !data.action_url && <p>Payment did not complete. Check your card details or try another card to enable sending.</p>}
      </section>
      {!data.action_url && <form className="billing-form" onSubmit={submit}>
        <h2>{usesSavedCard ? 'Change seats' : 'Subscribe'}</h2>
        <p className="muted">$12 per seat per month.</p>
        <label>Seats
          <input name="seats" type="number" min="1" max="10000" required
            disabled={busy} value={draftSeats ?? String(data.seats || 1)} onChange={(event) => {
              attempt.current = null;
              setDraftSeats(event.target.value);
            }} />
        </label>
        {!usesSavedCard && !attempt.current?.token && <fieldset disabled={busy}>
          <legend>Payment card</legend>
          <label>Card number<input name="number" inputMode="numeric" autoComplete="cc-number" required /></label>
          <div className="billing-card-row">
            <label>Expiry month<input name="month" type="number" min="1" max="12" autoComplete="cc-exp-month" required /></label>
            <label>Expiry year<input name="year" type="number" min="2000" autoComplete="cc-exp-year" required /></label>
            <label>Security code<input name="cvc" inputMode="numeric" autoComplete="cc-csc" pattern="[0-9]{3,4}" required /></label>
          </div>
        </fieldset>}
        <button className="button primary" type="submit" disabled={busy}>{busy ? 'Processing…' : usesSavedCard ? 'Save seat count' : 'Subscribe'}</button>
      </form>}
      {notice && <p className="feedback billing-feedback" role="status">{notice}</p>}
    </>}
  </main>;
}
