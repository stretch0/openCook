import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { json, origin, send, setup, signUp } from './test-utils.js';

function webDir() {
  const dir = mkdtempSync(join(tmpdir(), 'opencook-web-'));
  writeFileSync(
    join(dir, 'index.html'),
    '<html><head><meta charset="utf-8" /><title>openCook</title>' +
      '<meta name="description" content="Your self-hosted recipe book." />' +
      '</head><body></body></html>',
  );
  return dir;
}

const meta = (html: string, key: string) =>
  html.match(
    new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`),
  )?.[1];

describe('link previews', () => {
  it('previews the app as the app', async () => {
    const { app } = setup({ WEB_DIR: webDir() });
    for (const path of ['/', '/list']) {
      const html = await (await app.request(path)).text();
      expect(meta(html, 'og:title')).toBe('openCook');
      expect(meta(html, 'og:image')).toBe(`${origin}/og-app.png`);
      expect(html.match(/<title>/g)).toHaveLength(1);
    }
  });

  it('previews an invite as an invite, saying who sent it', async () => {
    const { app } = setup({ WEB_DIR: webDir() });
    const { cookie } = await signUp(app, 'alex@example.com');
    const invite = await json(
      await send(app, cookie, 'POST', '/api/household/invites'),
    );
    const html = await (await app.request(`/join/${invite.code}`)).text();
    expect(meta(html, 'og:title')).toBe(
      'alex invited you to share their shopping list',
    );
    expect(meta(html, 'og:description')).toMatch(
      /^Join .+ on openCook to share the shopping list, meal plan and pantry/,
    );
    expect(meta(html, 'og:image')).toBe(`${origin}/og-invite.png`);
    expect(html).toContain('<title>alex invited you');

    const gone = await (await app.request('/join/not-a-code')).text();
    expect(meta(gone, 'og:title')).toBe('openCook invite');
    expect(meta(gone, 'og:description')).toMatch(/expired/);
  });
});
