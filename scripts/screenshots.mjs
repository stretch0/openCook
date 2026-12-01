// Takes the README screenshots from a running demo (DEMO_MODE=true).
//
//   node scripts/screenshots.mjs [url]     (default http://localhost:3000)
//
// Writes PNGs to docs/images/. Needs Playwright's Chromium, or CHROMIUM_PATH.
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const out = new URL('../docs/images/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

async function capture(theme) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: theme,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const api = async (path) => (await page.request.get(base + path)).json();
  const shot = async (name) => {
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}${name}-${theme}.png` });
    console.log(`${name}-${theme}.png`);
  };

  await page.goto(`${base}/login`);
  await page.getByRole('button', { name: 'Try the demo' }).click();
  await page.waitForURL(`${base}/`);
  await shot('recipes');

  const recipes = await api('/api/recipes');
  const dal = recipes.find((r) => r.title === 'Weeknight red lentil dal');
  await page.goto(`${base}/recipes/${dal.id}`);
  // Mid-cook: the first ingredients ticked off, ingredients at the top.
  const boxes = page.getByRole('checkbox');
  for (const i of [0, 1, 2]) await boxes.nth(i).check();
  await page.evaluate(() => {
    const heading = [...document.querySelectorAll('h2')].find(
      (h) => h.textContent === 'Ingredients',
    );
    const top = heading.closest('section').getBoundingClientRect().top;
    window.scrollTo(0, top + window.scrollY - 76);
  });
  await shot('recipe');

  await page.goto(`${base}/plan`);
  await shot('plan');

  await page.goto(`${base}/list`);
  await shot('list');

  await context.close();
}

await capture('light');
await capture('dark');
await browser.close();
