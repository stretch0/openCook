import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { type Db, schema } from '@opencook/db';
import { createApp } from '../app.js';
import { createAuth } from '../auth.js';
import type { Config } from '../config.js';
import { seedCatalogue } from '../services/items.js';
import { seedDemo } from './seed.js';

/**
 * Empties the database and uploaded files, then seeds the demo again. Only
 * for DEMO_MODE: everything anyone did on the demo is lost.
 */
export async function resetDemo(db: Db, config: Config, now = new Date()) {
  const sqlite = db.$client;
  const tables = sqlite
    .prepare(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name != '__drizzle_migrations'",
    )
    .all() as { name: string }[];
  sqlite.pragma('foreign_keys = OFF');
  try {
    sqlite.transaction(() => {
      for (const { name } of tables) {
        sqlite.prepare(`delete from "${name}"`).run();
      }
    })();
  } finally {
    sqlite.pragma('foreign_keys = ON');
  }
  rmSync(join(config.dataDir, 'uploads'), { recursive: true, force: true });
  seedCatalogue(db);

  // Seeding goes through the API, without demo mode's limits on visitors.
  const seeding = { ...config, demo: false, logRequests: false };
  const app = createApp({
    db,
    auth: createAuth(db, seeding, { rateLimit: false }),
    config: seeding,
    // Nothing to deliver: nobody on the demo is on the fediverse.
    federation: { queue: false },
  });
  await seedDemo(app, config.origin, now);
  // Seeding signed people in; nobody stays signed in from it.
  db.delete(schema.session).run();
}

const DAY_MS = 86_400_000;

/** Milliseconds until the next 04:00 UTC. */
export function untilNextReset(now = new Date()) {
  const next = new Date(now);
  next.setUTCHours(4, 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setTime(next.getTime() + DAY_MS);
  return next.getTime() - now.getTime();
}

/** Resets the demo every night at 04:00 UTC. Returns a stop function. */
export function scheduleDemoReset(db: Db, config: Config) {
  let timer: NodeJS.Timeout;
  const arm = () => {
    timer = setTimeout(async () => {
      try {
        await resetDemo(db, config);
        console.log('Demo reset');
      } catch (e) {
        console.error('Demo reset failed', e);
      }
      arm();
    }, untilNextReset());
  };
  arm();
  return () => clearTimeout(timer);
}
