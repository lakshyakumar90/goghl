import { useEffect, useState } from 'react';

export function useLiveInbox(workspace: string, refresh: () => void, resync: () => void) {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    let active = true;
    let socket: WebSocket;
    let retry: number | undefined;
    let batch: number | undefined;
    let cursor: number | undefined;
    let backoff = 500;

    function connect() {
      const url = new URL('/ws', window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('workspace', workspace);
      if (cursor !== undefined) url.searchParams.set('after', String(cursor));
      socket = new WebSocket(url);
      socket.onopen = () => {
        if (!active) return;
        backoff = 500;
        setConnected(true);
        refresh();
      };
      socket.onmessage = ({ data }) => {
        if (!active || typeof data !== 'string') return;
        try {
          const event = JSON.parse(data);
          if (event?.type === 'inbox.resync' && Number.isSafeInteger(event.after) && event.after >= 0) {
            cursor = event.after;
            resync();
            return;
          }
          if (!event || !Number.isSafeInteger(event.seq) || event.seq <= (cursor ?? -1)) return;
          cursor = event.seq;
          if (typeof event.contact !== 'string') return;
          if (batch !== undefined) return;
          batch = window.setTimeout(() => {
            batch = undefined;
            refresh();
          }, 120);
        } catch {
          // Ignore frames outside the inbox protocol.
        }
      };
      socket.onclose = () => {
        if (!active) return;
        setConnected(false);
        retry = window.setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, 8000);
      };
    }

    window.addEventListener('focus', refresh);
    connect();
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.clearTimeout(retry);
      window.clearTimeout(batch);
      socket.close();
    };
  }, [workspace, refresh, resync]);
  return connected;
}
