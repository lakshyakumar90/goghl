import express, { type ErrorRequestHandler } from 'express';
import { createServer } from 'node:http';
import { config } from './config.js';
import { payboxWebhook } from './controllers/paybox-webhook.js';
import { webhook } from './controllers/webhook.js';
import { closeDb, connectDb } from './db.js';
import { Conversation, Message } from './models/inbox.js';
import { redis } from './redis.js';
import { api } from './routes/api.js';
import { auth } from './routes/auth.js';
import { grader } from './routes/grader.js';
import { Billing, BillingReceipt } from './models/billing.js';
import { runBilling } from './services/billing.js';
import { ReplayEvent, ReplayState } from './models/replay.js';
import { initializeReplay, runReplay } from './services/replay.js';
import { runSender } from './services/sender.js';
import { attachSockets } from './services/socket.js';

const app = express();
app.disable('x-powered-by');
app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.post('/webhooks/pigeon', express.raw({ type: () => true, inflate: false }), webhook);
app.post('/webhooks/paybox', express.raw({ type: () => true, inflate: false }), payboxWebhook);
app.use('/__grader', grader);
app.use(express.json());
app.use('/auth', auth);
app.use('/api', api);
const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.status >= 400 && error.status < 500) return void res.sendStatus(error.status);
  console.error(error);
  res.sendStatus(503);
};
app.use(handleError);

const server = createServer(app);
const closeSockets = attachSockets(server);
const stop = new AbortController();

try {
  await Promise.all([connectDb(), redis.connect()]);
  await Promise.all([Conversation.init(), Message.init(), ReplayEvent.init(), ReplayState.init(), Billing.init(), BillingReceipt.init()]);
  await initializeReplay();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, resolve);
  });
  console.log('Server listening on port', config.port);
  const workers = [runSender(stop.signal), runReplay(stop.signal), runBilling(stop.signal)];

  const shutdown = async () => {
    if (stop.signal.aborted) return;
    stop.abort();
    closeSockets();
    try {
      await Promise.all([...workers, new Promise<void>((resolve) => server.close(() => resolve()))]);
      await Promise.all([closeDb(), redis.quit()]);
    } finally {
      redis.disconnect();
    }
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => void shutdown().catch((error) => {
      console.error(error);
      process.exitCode = 1;
    }));
  }
} catch (error) {
  console.error('Startup failed:', error);
  closeSockets();
  redis.disconnect();
  await closeDb();
  process.exitCode = 1;
}
