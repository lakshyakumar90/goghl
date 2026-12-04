export interface Workspace {
  id: string;
  role: 'admin' | 'agent';
}
export interface User {
  sub: string;
  workspaces: Workspace[];
}
export interface Conversation {
  contact: string;
  assignee: string | null;
  closed: boolean;
  activity: string;
}
export interface Message {
  kind: 'inbound' | 'outbound';
  ref: string;
  text: string;
  occurredAt: string;
  status?: 'queued' | 'sent' | 'delivered' | 'failed';
}

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(status === 401 ? 'Your session expired. Sign in again.' : 'Switchboard could not complete the request.');
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<T>;
}

function path(workspace: string, contact?: string, action?: string) {
  const thread = contact === undefined ? '' : '/' + encodeURIComponent(contact) + '/' + action;
  return '/api/conversations' + thread + '?' + new URLSearchParams({ workspace });
}

async function update(url: string, method: string, body?: object) {
  const response = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new ApiError(response.status);
}

export const inboxApi = {
  me: (signal: AbortSignal) => request<User>('/api/me', { signal }),
  list: (workspace: string, page: number, signal: AbortSignal) =>
    request<{ conversations: Conversation[]; nextPage: number | null }>(path(workspace) + '&page=' + page, { signal }),
  messages: (workspace: string, contact: string, signal: AbortSignal) =>
    request<{ messages: Message[] }>(path(workspace, contact, 'messages'), { signal }),
  claim: (workspace: string, contact: string) => update(path(workspace, contact, 'claim'), 'POST'),
  close: (workspace: string, contact: string, closed: boolean) =>
    update(path(workspace, contact, 'state'), 'PUT', { closed }),
  reply: (workspace: string, contact: string, text: string, ref: string) =>
    update(path(workspace, contact, 'reply'), 'POST', { text, client_ref: ref }),
};
