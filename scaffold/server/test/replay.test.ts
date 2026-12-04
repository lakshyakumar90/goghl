import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { WebSocket } from 'ws';

const mongoUrl = new URL(process.env.MONGO_URL ?? 'mongodb://localhost:27017');
mongoUrl.pathname = '/switchboard_replay_test_' + randomBytes(8).toString('hex');
process.env.MONGO_URL = mongoUrl.href;

const { connectDb, closeDb } = await import('../src/db.js');
const { Conversation, Message } = await import('../src/models/inbox.js');
const { ReplayEvent, ReplayState } = await import('../src/models/replay.js');
const { initializeReplay, projectOne } = await import('../src/services/replay.js');
const { claim, receive } = await import('../src/services/inbox.js');
const { redis } = await import('../src/redis.js');
const { attachSockets } = await import('../src/services/socket.js');

const worker = `
  const { writeSync } = await import('node:fs');
  const { connectDb } = await import('./src/db.ts');
  const { receive } = await import('./src/services/inbox.ts');
  const { projectOne } = await import('./src/services/replay.ts');
  const { ReplayEvent, ReplayState } = await import('./src/models/replay.ts');
  const { Message } = await import('./src/models/inbox.ts');
  const [point, ref] = process.argv.slice(1);
  const crash = () => {
    writeSync(1, 'CRASH_POINT ' + point);
    process.kill(process.pid, 'SIGKILL');
  };
  await connectDb();
  if (point === 'mutation') {
    const insert = Message.updateOne.bind(Message);
    Message.updateOne = async (...args) => {
      const result = await insert(...args);
      crash();
      return result;
    };
  }
  await receive('ws_acme', '+14155550101', ref, 'hello', new Date(0));
  if (point === 'mutation') throw new Error('Missed mutation crash point');
  const model = point === 'checkpoint' ? ReplayState : point === 'source-cleanup' ? Message : ReplayEvent;
  const update = model.updateOne.bind(model);
  model.updateOne = async (...args) => {
    if (point === 'reservation') crash();
    const result = await update(...args);
    crash();
    return result;
  };
  await projectOne('ws_acme');
  throw new Error('Missed crash point ' + point);
`;

async function crashAt(point: string, ref: string) {
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', worker, point, ref], {
    cwd: new URL('../', import.meta.url),
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  const timeout = setTimeout(() => child.kill('SIGKILL'), 30000);
  try {
    const [code] = await once(child, 'close');
    assert.notEqual(code, 0);
    assert.match(output, new RegExp('CRASH_POINT ' + point));
  } finally {
    clearTimeout(timeout);
  }
}

test('replay survives worker death and recovers a cursor older than retained events', async () => {
  const session = randomBytes(32).toString('base64url');
  const sessionKey = 'switchboard:session:' + session;
  const server = createServer();
  const closeSockets = attachSockets(server);
  let socket: WebSocket | undefined;
  try {
    await connectDb();
    assert.equal(mongoose.connection.name, mongoUrl.pathname.slice(1));
    await redis.connect();
    await Promise.all([Conversation.init(), Message.init(), ReplayEvent.init(), ReplayState.init()]);
    const legacy = mongoose.connection.collection<{ _id: string; seq: number; events: object[] }>('streams');
    await legacy.insertOne({ _id: 'ws_globex', seq: 1, events: [{ seq: 1, type: 'message.inbound', contact: 'legacy' }] });
    await initializeReplay();
    await initializeReplay();
    assert.equal(await ReplayEvent.countDocuments({ workspace: 'ws_globex', seq: 1 }), 1);
    assert.equal((await legacy.findOne({ _id: 'ws_globex' }))?.events, undefined);

    const agents = ['one', 'two', 'three', 'four', 'five', 'six'];
    const claims = await Promise.all(agents.map((agent) => claim('ws_globex', 'claim-race', agent)));
    assert.equal(claims.filter(Boolean).length, 1);
    assert.ok(await claim('ws_globex', 'claim-race', agents[claims.indexOf(true)]));
    assert.ok(await projectOne('ws_globex'));
    assert.equal(await ReplayEvent.countDocuments({ workspace: 'ws_globex', type: 'conversation.assigned' }), 1);

    const crashPoints = ['mutation', 'reservation', 'event-insert', 'source-cleanup', 'checkpoint'];
    for (const [index, point] of crashPoints.entries()) {
      const ref = 'crash-' + point;
      const seq = index + 1;
      await crashAt(point, ref);
      assert.equal(await Message.countDocuments({ ref }), 1);
      assert.equal((await ReplayState.findById('ws_acme').orFail()).seq, point === 'checkpoint' ? seq : seq - 1);
      await Promise.all([projectOne('ws_acme'), projectOne('ws_acme')]);
      assert.ok(await Conversation.exists({ workspace: 'ws_acme', contact: '+14155550101' }));
      await receive('ws_acme', '+14155550101', ref, 'hello', new Date(0));
      assert.equal(await projectOne('ws_acme'), false);
      assert.equal(await ReplayEvent.countDocuments({ workspace: 'ws_acme', message_id: ref, seq }), 1,
        'expected exactly one replay frame after ' + point);
    }

    const indexes = await ReplayEvent.collection.indexes();
    assert.ok(indexes.some((index) => index.unique && index.key?.workspace === 1 && index.key?.seq === 1));
    assert.ok(indexes.some((index) => index.expireAfterSeconds === 0 && index.key?.expiresAt === 1));
    await ReplayEvent.updateOne({ workspace: 'ws_acme', seq: 1 }, { $set: { expiresAt: new Date(0) } });
    await redis.set(sessionKey, JSON.stringify({
      sub: 'replay-test', workspaces: [{ id: 'ws_acme', role: 'agent' }],
    }), 'EX', 30);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    socket = new WebSocket('ws://127.0.0.1:' + address.port + '/ws?workspace=ws_acme&after=0', {
      headers: { cookie: 'sb_session=' + session },
    });
    const frames: { type: string; after?: number; seq?: number }[] = [];
    socket.on('message', (data) => frames.push(JSON.parse(data.toString())));
    socket.on('error', () => socket?.terminate());
    const deadline = Date.now() + 5000;
    while (frames.length === 0 && Date.now() < deadline) await delay(20);
    assert.deepEqual(frames[0], { type: 'inbox.resync', after: crashPoints.length });

    await receive('ws_acme', '+14155550101', 'after-resync', 'hello', new Date(0));
    await projectOne('ws_acme');
    while (frames.length < 2 && Date.now() < deadline) await delay(20);
    assert.equal(frames[1]?.seq, crashPoints.length + 1);
  } finally {
    socket?.terminate();
    closeSockets();
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (redis.status === 'ready') await redis.del(sessionKey);
    redis.disconnect();
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === mongoUrl.pathname.slice(1)) {
      await mongoose.connection.dropDatabase();
    }
    await closeDb();
  }
});
