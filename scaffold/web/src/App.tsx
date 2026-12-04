import { useState } from 'react';
import { ApiError, inboxApi } from './api/inbox';
import { useRequest } from './api/useRequest';
import { Feedback, RequestError } from './components/Feedback';
import { BillingPage } from './pages/Billing';
import { Inbox } from './pages/Inbox';

export function App() {
  const [revision, setRevision] = useState(0);
  const { data: user, error, loading } = useRequest(inboxApi.me, revision);
  const [selectedWorkspace, setWorkspace] = useState('');
  const [showBilling, setShowBilling] = useState(false);
  const workspace = user?.workspaces.find(({ id }) => id === selectedWorkspace) ?? user?.workspaces[0];

  if (user) return <div className="app">
    <header className="app-header">
      <span className="wordmark">Switchboard</span>
      {workspace && <label className="workspace">Workspace
        <select value={workspace.id} onChange={(event) => { setWorkspace(event.target.value); setShowBilling(false); }}>
          {user.workspaces.map(({ id }) => <option key={id} value={id}>{workspaceName(id)}</option>)}
        </select>
      </label>}
      {workspace?.role === 'admin' && <button type="button" className="button" onClick={() => setShowBilling(!showBilling)}>
        {showBilling ? 'Back to inbox' : 'Billing'}
      </button>}
      <span className="identity">{user.sub.replace(/^u_/, '')}{workspace && ' / ' + workspace.role}</span>
    </header>
    {workspace && showBilling && workspace.role === 'admin' ? <BillingPage key={workspace.id} workspace={workspace.id} /> :
      workspace ? <Inbox key={workspace.id} workspace={workspace.id} user={user.sub} /> :
      <Feedback>Your account has no workspaces.</Feedback>}
  </div>;

  const signedOut = error instanceof ApiError && error.status === 401;
  return <main className="entry">
    <div>
      <h1>Switchboard</h1>
      {loading && <Feedback>Checking your session…</Feedback>}
      {signedOut && <>
        <p>Sign in to open your team inbox.</p>
        <a className="button primary" href="/auth/login">Sign in</a>
      </>}
      {!signedOut && error !== undefined && <RequestError error={error} retry={() => setRevision((value) => value + 1)} />}
    </div>
  </main>;
}

function workspaceName(id: string) {
  if (id === 'ws_acme') return 'Acme';
  if (id === 'ws_globex') return 'Globex';
  return id;
}
