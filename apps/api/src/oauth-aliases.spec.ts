import { createHash, randomBytes } from 'node:crypto';
import { loadConfig } from './config.js';
import { type App, origin, setup, signUp } from './test-utils.js';

// An instance that moved from its Fly address to its own domain, and still
// answers on the old one so AI assistants connected through it keep working.
const old = 'https://cooks.fly.example';
const redirect = 'https://claude.example/api/callback';
const env = { ORIGIN: origin, ORIGIN_ALIASES: `${old}/` };

function pkce() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

const getJson = async (app: App, url: string) =>
  (await (await app.request(url)).json()) as Record<string, unknown>;

function token(app: App, at: string, form: Record<string, string>) {
  return app.request(`${at}/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
}

/** Connects an assistant the way it did before the move: all at `at`. */
async function connectAt(app: App, at: string) {
  const { cookie } = await signUp(app, 'cook@example.com');
  const client = (await (
    await app.request(`${at}/oauth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude',
        redirect_uris: [redirect],
      }),
    })
  ).json()) as { client_id: string };
  const { verifier, challenge } = pkce();
  const approved = await app.request(`${at}/api/oauth/approve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, origin: at },
    body: JSON.stringify({
      params: {
        response_type: 'code',
        client_id: client.client_id,
        redirect_uri: redirect,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        resource: `${at}/mcp`,
      },
    }),
  });
  const back = new URL(
    ((await approved.json()) as { redirectTo: string }).redirectTo,
  );
  const res = await token(app, at, {
    grant_type: 'authorization_code',
    code: back.searchParams.get('code') as string,
    code_verifier: verifier,
    client_id: client.client_id,
    redirect_uri: redirect,
    resource: `${at}/mcp`,
  });
  expect(res.status).toBe(200);
  const tokens = (await res.json()) as {
    access_token: string;
    refresh_token: string;
  };
  return {
    iss: back.searchParams.get('iss'),
    clientId: client.client_id,
    tokens,
  };
}

describe('ORIGIN_ALIASES', () => {
  it('reads as a list of origins, after ORIGIN', () => {
    const config = loadConfig({
      ORIGIN: 'https://recipes.example',
      ORIGIN_ALIASES: ' https://a.example/, https://b.example ',
    });
    expect(config.origins).toEqual([
      'https://recipes.example',
      'https://a.example',
      'https://b.example',
    ]);
    expect(config.trustedOrigins).toContain('https://a.example');
    expect(() => loadConfig({ ORIGIN_ALIASES: 'not a url' })).toThrow(
      /ORIGIN_ALIASES/,
    );
  });

  it('describes the server at whichever address it was asked at', async () => {
    const { app } = setup(env);
    expect(
      await getJson(app, `${old}/.well-known/oauth-protected-resource/mcp`),
    ).toMatchObject({ resource: `${old}/mcp`, authorization_servers: [old] });
    expect(
      await getJson(app, `${old}/.well-known/oauth-authorization-server`),
    ).toMatchObject({ issuer: old, token_endpoint: `${old}/oauth/token` });
    expect(
      await getJson(app, `${origin}/.well-known/oauth-protected-resource/mcp`),
    ).toMatchObject({ resource: `${origin}/mcp` });

    const res = await app.request(`${old}/mcp`, { method: 'POST' });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(
      `${old}/.well-known/oauth-protected-resource/mcp`,
    );
  });

  it('keeps an assistant connected through the old address working', async () => {
    const { app } = setup(env);
    const { iss, clientId, tokens } = await connectAt(app, old);
    expect(iss).toBe(old);

    // Its access token works at either address.
    for (const at of [old, origin]) {
      const res = await app.request(`${at}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${tokens.access_token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-06-18',
            capabilities: {},
            clientInfo: { name: 'test', version: '1' },
          },
        }),
      });
      expect(res.status).toBe(200);
    }

    // When it expires, refreshing names the old address, and that's fine.
    const refreshed = await token(app, old, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: clientId,
      resource: `${old}/mcp`,
    });
    expect(refreshed.status).toBe(200);

    // Or names it while reaching the new one, if the app re-read discovery.
    const { refresh_token } = (await refreshed.json()) as {
      refresh_token: string;
    };
    const crossed = await token(app, origin, {
      grant_type: 'refresh_token',
      refresh_token,
      client_id: clientId,
      resource: `${old}/mcp`,
    });
    expect(crossed.status).toBe(200);
  });

  it('still only issues tokens for its own addresses', async () => {
    const { app } = setup(env);
    const { clientId, tokens } = await connectAt(app, origin);
    const res = await token(app, origin, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: clientId,
      resource: 'https://elsewhere.example/mcp',
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'invalid_target' });
  });

  it('tells the app at the old address to share links at ORIGIN', async () => {
    const { app } = setup(env);
    expect(await getJson(app, `${old}/api/instance`)).toMatchObject({ origin });
  });

  it('answers as ORIGIN when there are no aliases', async () => {
    const { app } = setup({ ORIGIN: origin });
    expect(
      await getJson(app, `${old}/.well-known/oauth-protected-resource/mcp`),
    ).toMatchObject({ resource: `${origin}/mcp` });
  });
});
