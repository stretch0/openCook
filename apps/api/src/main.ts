import { serve } from '@hono/node-server';
import { createDb, runMigrations } from '@opencook/db';
import { createApp } from './app.js';
import { createAuth } from './auth.js';
import { resetDemo, scheduleDemoReset } from './demo/reset.js';
import { loadConfig } from './config.js';
import { scheduleGuestCleanup } from './services/guests.js';
import { seedCatalogue } from './services/items.js';
import { tidyIngredients } from './services/tidy.js';
import { version } from './version.js';

const config = loadConfig();
const db = createDb(config.databasePath);
const migrated = runMigrations(db, config.migrationsDir);
if (migrated) {
  console.log(
    `Applied ${migrated} database update${migrated === 1 ? '' : 's'}`,
  );
}
const seeded = seedCatalogue(db);
if (seeded) console.log(`Added ${seeded} items to the shared catalogue`);
const tidied = tidyIngredients(db);
if (tidied.ingredients || tidied.items || tidied.lines) {
  console.log(
    `Tidied ingredient names: ${tidied.ingredients} ingredients re-read, ${tidied.items} items merged, ${tidied.lines} list lines combined`,
  );
}
let stopDemo: (() => void) | undefined;
if (config.demo) {
  // Before answering anyone: a visitor never sees a half-filled demo.
  await resetDemo(db, config);
  stopDemo = scheduleDemoReset(db, config);
  console.log(
    'Demo mode: sample data loaded; it resets every night at 04:00 UTC',
  );
}

// Guests who saved nothing, or stopped coming back (services/guests.ts).
// Runs even with guest access off, for guests made while it was on.
const stopGuestCleanup = scheduleGuestCleanup(db, config.dataDir);

const auth = createAuth(db, config);
const app = createApp({ db, auth, config });

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(
    `openCook ${version} listening on http://localhost:${info.port} (origin ${config.origin})`,
  );
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopDemo?.();
    stopGuestCleanup();
    server.close();
    db.$client.close();
    process.exit(0);
  });
}
