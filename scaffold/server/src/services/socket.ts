import type { Server } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket, WebSocketServer } from 'ws';
import { ReplayEvent, ReplayState } from '../models/replay.js';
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
      const cursor = after === null ? (await ReplayState.findById(workspace).select('seq').lean())?.seq ?? 0 : Number(after);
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
    const state = await ReplayState.findById(workspace).select('seq floor').lean().orFail();
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 1024 * 1024) return ws.close(1013);
    if (cursor < state.floor || cursor > state.seq) {
      cursor = state.seq;
      ws.send(JSON.stringify({ type: 'inbox.resync', after: cursor }));
    }

    if (cursor < state.seq) {
      const frames = await ReplayEvent.find({
        workspace, seq: { $gt: cursor, $lte: state.seq }, expiresAt: { $gt: new Date() },
      }).sort({ seq: 1 }).limit(100).select('-_id -workspace -expiresAt -__v').lean();
      if (ws.readyState !== WebSocket.OPEN) return;
      const contiguous = frames.length > 0 && frames.every((frame, index) => frame.seq === cursor + index + 1);
      if (!contiguous) {
        cursor = state.seq;
        ws.send(JSON.stringify({ type: 'inbox.resync', after: cursor }));
      } else {
        for (const frame of frames) {
          ws.send(JSON.stringify(frame));
          cursor = frame.seq;
        }
        if (cursor < state.seq) continue;
      }
    }
    await delay(200);
  }
}
