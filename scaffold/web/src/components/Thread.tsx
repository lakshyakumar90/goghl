import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, inboxApi, type Conversation } from '../api/inbox';
import { useRequest } from '../api/useRequest';
import { Feedback, RequestError } from './Feedback';

const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function Thread({ workspace, conversation, user, revision, refresh, back }: {
  workspace: string;
  conversation: Conversation;
  user: string;
  revision: number;
  refresh: () => void;
  back: () => void;
}) {
  const { contact } = conversation;
  const load = useCallback((signal: AbortSignal) => inboxApi.messages(workspace, contact, signal), [workspace, contact]);
  const { data, error, loading } = useRequest(load, revision);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = useRef<{ text: string; ref: string } | null>(null);
  const feed = useRef<HTMLOListElement>(null);
  const stickToBottom = useRef(true);
  const latestMessage = data?.messages.at(-1)?.ref;

  useEffect(() => {
    if (feed.current && stickToBottom.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [latestMessage]);

  async function perform(action: () => Promise<void>, failure: string, onSuccess?: () => void) {
    setBusy(true);
    setNotice('');
    try {
      await action();
      onSuccess?.();
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) setNotice('Another agent already claimed this conversation.');
      else if (reason instanceof ApiError && reason.status === 402) setNotice('Sending is paused. Ask a workspace admin to check billing.');
      else if (reason instanceof ApiError && reason.status === 401) setNotice(reason.message);
      else setNotice(failure);
    } finally {
      refresh();
      setBusy(false);
    }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy || conversation.closed) return;
    const attempt = pending.current?.text === text ? pending.current : { text, ref: crypto.randomUUID() };
    pending.current = attempt;
    void perform(() => inboxApi.reply(workspace, contact, attempt.text, attempt.ref),
      'Could not confirm your reply. Send again to retry.', () => {
        pending.current = null;
        setDraft('');
        stickToBottom.current = true;
      });
  }

  return <section className="thread" aria-label="Conversation">
    <header className="thread-header">
      <button type="button" className="button mobile-back" onClick={back}>Back to inbox</button>
      <div>
        <h2>{contact}</h2>
        <p className="muted">{conversation.closed ? 'Closed' : 'Open'} / {
          conversation.assignee === user ? 'Assigned to you' : conversation.assignee ?? 'Unassigned'
        }</p>
      </div>
      <div className="actions">
        {!conversation.assignee && <button type="button" className="button" disabled={busy}
          onClick={() => void perform(() => inboxApi.claim(workspace, contact), 'Could not claim the conversation.')}>Claim</button>}
        <button type="button" className="button" disabled={busy}
          onClick={() => void perform(() => inboxApi.close(workspace, contact, !conversation.closed),
            'Could not update the conversation state.')}>{conversation.closed ? 'Reopen' : 'Close'}</button>
      </div>
    </header>
    {error !== undefined && <RequestError error={error} retry={refresh} />}
    {loading && !data && <Feedback>Loading messages…</Feedback>}
    {data?.messages.length === 0 && <Feedback>No messages in this conversation yet.</Feedback>}
    <ol className="messages" ref={feed} onScroll={({ currentTarget }) => {
      stickToBottom.current = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 48;
    }}>
      {data?.messages.map((message) => <li key={message.kind + ':' + message.ref} className={message.kind}>
        <p className="message-text">{message.text}</p>
        <p className="message-meta">
          <time dateTime={message.occurredAt}>{time.format(new Date(message.occurredAt))}</time>
          {message.status && <span className={'delivery ' + message.status}>{message.status}</span>}
        </p>
      </li>)}
    </ol>
    {notice && <p className="notice" role="alert">{notice}</p>}
    <form className="composer" onSubmit={send}>
      <label htmlFor="reply">Reply</label>
      <textarea id="reply" rows={3} value={draft} disabled={busy || conversation.closed}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={conversation.closed ? 'Reopen the conversation to reply' : 'Write a reply'} />
      <button type="submit" className="button primary" disabled={busy || !draft.trim() || conversation.closed}>Send reply</button>
    </form>
  </section>;
}
