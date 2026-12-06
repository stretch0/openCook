import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Db, createDb, runMigrations } from '@opencook/db';
import { createApp } from './app.js';
import { createAuth } from './auth.js';
import { type Config, loadConfig } from './config.js';
import { seedCatalogue } from './services/items.js';
import { type SendPush, TimerBell } from './services/timers.js';

const migrationsDir = fileURLToPath(
  new URL('../../../libs/db-migrations/migrations', import.meta.url),
);

/** An app on an in-memory database, with files in a fresh temporary DATA_DIR. */
export function setup(
  env: Record<string, string> = {},
  {
    clientFetch,
    photoFetch,
    federation,
    sendPush = async () => undefined,
  }: {
    clientFetch?: typeof fetch;
    photoFetch?: typeof fetch;
    federation?: Parameters<typeof createApp>[0]['federation'];
    /** How timer notifications are sent; nothing is sent by default. */
    sendPush?: SendPush;
  } = {},
): {
  app: ReturnType<typeof createApp>;
  db: Db;
  config: Config;
  timers: TimerBell;
} {
  const config = loadConfig({
    DATABASE_URL: ':memory:',
    DATA_DIR: mkdtempSync(join(tmpdir(), 'opencook-test-')),
    MIGRATIONS_DIR: migrationsDir,
    LOG_REQUESTS: 'false',
    ...env,
  });
  const db = createDb(config.databasePath);
  runMigrations(db, config.migrationsDir);
  seedCatalogue(db);
  // Tests ring timers by calling tick(); nothing ticks on its own.
  const timers = new TimerBell(db, config, {
    send: sendPush,
    tickMs: 24 * 3600_000,
  });
  const app = createApp({
    db,
    auth: createAuth(db, config, { rateLimit: false }),
    config,
    clientFetch,
    photoFetch,
    // Deliver during the request, so tests can see what was sent.
    federation: { queue: false, ...federation },
    timers,
  });
  return { app, db, config, timers };
}

export type App = ReturnType<typeof setup>['app'];

export const origin = 'http://localhost:3000';

export async function signUp(app: App, email: string, extra: object = {}) {
  const res = await app.request('/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({
      name: email.split('@')[0],
      email,
      password: 'correct horse battery',
      ...extra,
    }),
  });
  const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
  return { res, cookie };
}

export function json(res: Response) {
  return res.json() as Promise<Record<string, unknown>>;
}

export function get(app: App, path: string, cookie = '') {
  return app.request(path, { headers: { cookie } });
}

/** A JSON request from the web app's origin. */
export function send(
  app: App,
  cookie: string,
  method: string,
  path: string,
  body?: unknown,
) {
  return app.request(path, {
    method,
    headers: { 'content-type': 'application/json', cookie, origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
