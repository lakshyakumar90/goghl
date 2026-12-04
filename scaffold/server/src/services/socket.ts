import type { Server } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket, WebSocketServer } from 'ws';
import { Stream } from '../models/inbox.js';
import { identity, isMember } from '../routes/auth.js';

export function attachSockets(server: Server) {
  const sockets = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const workspace = url.searchParams.get('workspace');
      const after = url.searchParams.get('after');
      const user = await identity(req.headers.cookie);
      if (url.pathname !== '/ws' || !workspace || !user || !isMember(user, workspace)
        || (after !== null && (!/^\d+$/.test(after) || !Number.isSafeInteger(Number(after))))) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        return;
      }
      const cursor = after === null ? (await Stream.findById(workspace).select('seq').lean())?.seq ?? 0 : Number(after);
      if (socket.destroyed) return;
      sockets.handleUpgrade(req, socket, head, (ws) => {
        ws.on('error', () => ws.terminate());
        void pump(ws, workspace, cursor).catch(() => ws.close(1011));
      });
    })().catch(() => socket.destroy());
  });
  return () => {
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
  };
}

async function pump(ws: WebSocket, workspace: string, cursor: number) {
  while (ws.readyState === WebSocket.OPEN) {
    const [batch] = await Stream.aggregate<{ events: { seq: number }[] }>([
      { $match: { _id: workspace } },
      { $project: { events: { $slice: [{ $filter: {
        input: '$events', as: 'event', cond: { $gt: ['$$event.seq', cursor] },
      } }, 100] } } },
    ]);
    for (const event of batch?.events ?? []) {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws.bufferedAmount > 1024 * 1024) return ws.close(1013);
      ws.send(JSON.stringify(event));
      cursor = event.seq;
    }
    if ((batch?.events.length ?? 0) < 100) await delay(200);
  }
}
