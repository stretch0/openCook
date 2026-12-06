import { schema } from '@opencook/db';
import { type PushTarget, awakeKey } from './services/timers.js';
import { get, json, send, setup, signUp } from './test-utils.js';

const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: { p256dh: 'BPublicKey', auth: 'authSecret' },
};

function recorder() {
  const sent: { target: PushTarget; payload: Record<string, unknown> }[] = [];
  const sendPush = async (target: PushTarget, payload: string) => {
    sent.push({ target, payload: JSON.parse(payload) });
  };
  return { sent, sendPush };
}

describe('timer notifications', () => {
  it('gives the same public key every time', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const a = await json(await get(app, '/api/push/key', cookie));
    const b = await json(await get(app, '/api/push/key', cookie));
    expect(a.publicKey).toMatch(/^[\w-]{80,}$/);
    expect(b.publicKey).toBe(a.publicKey);
  });

  it('only accepts browser push services', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://169.254.169.254/latest',
      'https://evil.example/push.apple.com',
      'https://fcm.googleapis.com:8443/x',
    ]) {
      const res = await send(app, cookie, 'POST', '/api/push/subscriptions', {
        ...subscription,
        endpoint,
      });
      expect(res.status, endpoint).toBe(400);
    }
    const ok = await send(app, cookie, 'POST', '/api/push/subscriptions', {
      ...subscription,
      endpoint: 'https://web.push.apple.com/QGuQyavXutnMei',
    });
    expect(ok.status).toBe(204);
  });

  it('rings a timer once, when it ends, on every device', async () => {
    const { sent, sendPush } = recorder();
    const { app, timers } = setup({}, { sendPush });
    const { cookie } = await signUp(app, 'cook@example.com');
    await send(app, cookie, 'POST', '/api/push/subscriptions', subscription);
    await send(app, cookie, 'POST', '/api/push/subscriptions', {
      ...subscription,
      endpoint: 'https://web.push.apple.com/phone',
    });
    const res = await send(app, cookie, 'POST', '/api/timers', {
      label: 'Pasta',
      seconds: 600,
      path: '/recipes/r1/cook',
    });
    expect(res.status).toBe(201);
    const timer = await json(res);
    const endsAt = Date.parse(timer.endsAt as string);

    expect(await timers.tick(endsAt - 1000)).toBe(0);
    expect(sent).toEqual([]);

    expect(await timers.tick(endsAt)).toBe(1);
    expect(sent.map((s) => s.target.endpoint).sort()).toEqual([
      subscription.endpoint,
      'https://web.push.apple.com/phone',
    ]);
    expect(sent[0].payload).toMatchObject({
      title: 'Timer done',
      body: 'Pasta',
      path: '/recipes/r1/cook',
      tag: `timer-${timer.id}`,
    });
    expect(sent[0].target.keys).toEqual(subscription.keys);

    expect(await timers.tick(endsAt + 5000)).toBe(0);
    expect(sent).toHaveLength(2);
    expect(timers.pending()).toBe(false);
  });

  it("doesn't ring a dismissed timer, or someone else's", async () => {
    const { sent, sendPush } = recorder();
    const { app, timers } = setup({}, { sendPush });
    const { cookie } = await signUp(app, 'cook@example.com');
    const other = await signUp(app, 'other@example.com');
    await send(app, cookie, 'POST', '/api/push/subscriptions', subscription);
    const timer = await json(
      await send(app, cookie, 'POST', '/api/timers', {
        label: 'Eggs',
        seconds: 60,
        path: '/recipes/r1/cook',
      }),
    );
    const stranger = await send(
      app,
      other.cookie,
      'DELETE',
      `/api/timers/${timer.id}`,
    );
    expect(stranger.status).toBe(404);
    const mine = await send(app, cookie, 'DELETE', `/api/timers/${timer.id}`);
    expect(mine.status).toBe(204);
    await timers.tick(Date.now() + 3600_000);
    expect(sent).toEqual([]);
  });

  it('forgets a device the push service says is gone', async () => {
    const { app, db, timers } = setup(
      {},
      {
        sendPush: async () => {
          throw Object.assign(new Error('Gone'), { statusCode: 410 });
        },
      },
    );
    const { cookie } = await signUp(app, 'cook@example.com');
    await send(app, cookie, 'POST', '/api/push/subscriptions', subscription);
    await send(app, cookie, 'POST', '/api/timers', {
      label: 'Rice',
      seconds: 1,
      path: '/recipes/r1/cook',
    });
    await timers.tick(Date.now() + 2000);
    expect(db.select().from(schema.pushSubscription).all()).toEqual([]);
  });

  it('only lets this server hold the keep-awake request', async () => {
    const { app } = setup();
    expect((await get(app, '/api/timers/awake?key=guess')).status).toBe(404);
  });

  it('holds the keep-awake request open while a timer waits', async () => {
    const { app, config } = setup();
    const url = `/api/timers/awake?key=${awakeKey(config)}`;
    // Nothing waiting: it ends at once.
    expect(await (await get(app, url)).text()).toBe('');

    const { cookie } = await signUp(app, 'cook@example.com');
    await send(app, cookie, 'POST', '/api/timers', {
      label: 'Stew',
      seconds: 3600,
      path: '/recipes/r1/cook',
    });
    const res = await get(app, url);
    expect(res.status).toBe(200);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const first = await reader.read();
    expect(first.done).toBe(false);
    await reader.cancel();
  });

  it('needs a signed-in cook', async () => {
    const { app } = setup();
    expect((await get(app, '/api/push/key')).status).toBe(401);
    const res = await app.request('/api/timers', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'x', seconds: 1, path: '/' }),
    });
    expect(res.status).toBe(401);
  });
});
