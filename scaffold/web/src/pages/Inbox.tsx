import { useCallback, useState } from 'react';
import { inboxApi, type Conversation } from '../api/inbox';
import { useLiveInbox } from '../api/useLiveInbox';
import { useRequest } from '../api/useRequest';
import { ConversationList } from '../components/ConversationList';
import { Feedback, RequestError } from '../components/Feedback';
import { Thread } from '../components/Thread';

export function Inbox({ workspace, user }: { workspace: string; user: string }) {
  const [page, setPage] = useState(1);
  const [selected, select] = useState<Conversation | null>(null);
  const [showThread, setShowThread] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const resync = useCallback(() => {
    setPage(1);
    select(null);
    setShowThread(false);
    refresh();
  }, [refresh]);
  const connected = useLiveInbox(workspace, refresh, resync);
  const load = useCallback((signal: AbortSignal) => inboxApi.list(workspace, page, signal), [workspace, page]);
  const { data, error, loading } = useRequest(load, revision);
  const rows = data?.conversations ?? [];
  const selectedRow = rows.find(({ contact }) => contact === selected?.contact) ?? selected;

  return <main className={'inbox' + (showThread && selectedRow ? ' showing-thread' : '')}>
    <section className="queue" aria-label="Inbox">
      <header className="queue-header">
        <h1>Inbox</h1>
        <span className={'connection' + (connected ? ' connected' : '')} role="status">
          {connected ? 'Live' : 'Connecting'}
        </span>
      </header>
      {error !== undefined && <RequestError error={error} retry={refresh} />}
      {!data && loading && <Feedback>Loading conversations…</Feedback>}
      {data && rows.length === 0 && <Feedback>{page === 1 ? 'No conversations yet.' : 'No conversations on this page.'}</Feedback>}
      <ConversationList rows={rows} selected={selected?.contact ?? null} select={(row) => {
        select(row);
        setShowThread(true);
      }} />
      {(page > 1 || data?.nextPage) && <nav className="pagination" aria-label="Inbox pages">
        <button type="button" className="button" disabled={page === 1 || loading}
          onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button type="button" className="button" disabled={!data?.nextPage || loading}
          onClick={() => setPage(page + 1)}>Next</button>
      </nav>}
    </section>
    {selectedRow ? <Thread key={selectedRow.contact} workspace={workspace} conversation={selectedRow}
      user={user} revision={revision} refresh={refresh} back={() => setShowThread(false)} /> :
      <section className="thread empty-thread" aria-label="Conversation">
        <h2>Select a conversation</h2>
        <p>Open a conversation to read messages and reply.</p>
      </section>}
  </main>;
}
