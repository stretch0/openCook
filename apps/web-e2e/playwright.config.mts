import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { defineBddConfig } from 'playwright-bdd';

// Kept free of @nx/* imports: Nx's native module fails to load inside Playwright's config loader.
const workspaceRoot = resolve(import.meta.dirname, '../..');

// E2E_PORT lets several checkouts run their e2e tests at once.
const port = Number(process.env['E2E_PORT'] ?? 3100);
const baseURL = process.env['BASE_URL'] || `http://localhost:${port}`;

// Each run starts from an empty database.
const dataDir = mkdtempSync(join(tmpdir(), 'opencook-e2e-'));

// The feature files (requirements, owned by people) and the steps that run
// them (code, owned by whoever changes the screens). `bddgen` turns them
// into Playwright tests in .features-gen. See features/README.md.
const testDir = defineBddConfig({
  features: 'features/*.feature',
  steps: 'steps/*.ts',
  outputDir: '.features-gen',
});

export default defineConfig({
  testDir,
  // Scenarios tagged @quarantine are flaky: they have a ticket and don't
  // block a merge. Run them with: npx playwright test --grep @quarantine
  grepInvert: process.env['QUARANTINE'] ? undefined : /@quarantine/,
  outputDir: './test-output/playwright/output',
  reporter: [
    ['list'],
    [
      'html',
      { outputFolder: './test-output/playwright/report', open: 'never' },
    ],
  ],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  // Runs the production setup: the API serving the built PWA on one origin.
  webServer: process.env['BASE_URL']
    ? undefined
    : [
        {
          command:
            'npx nx run-many -t build -p api web && node apps/api/dist/main.js',
          url: `${baseURL}/api/health`,
          reuseExistingServer: false,
          timeout: 180_000,
          cwd: workspaceRoot,
          env: {
            NODE_ENV: 'production',
            PORT: String(port),
            ORIGIN: baseURL,
            BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
            DATA_DIR: dataDir,
            WEB_DIR: 'apps/web/dist',
            // Each test account signs up from a made-up address (steps/
            // fixtures.ts), so the per-address sign-up limit doesn't slow
            // the run down.
            TRUST_PROXY: 'true',
          },
        },
      ],
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { executablePath: process.env['CHROMIUM_PATH'] },
      },
    },
  ],
});
