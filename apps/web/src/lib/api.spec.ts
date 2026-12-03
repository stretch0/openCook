import { z } from 'zod';
import { vi } from 'vitest';

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  anonymous: vi.fn(),
}));
vi.mock('./auth-client', () => ({
  authClient: {
    getSession: auth.getSession,
    signIn: { anonymous: auth.anonymous },
  },
}));

/** A fresh copy of the module, so who's signed in starts unknown. */
async function load() {
  vi.resetModules();
  return import('./api');
}

const ok = () =>
  Promise.resolve(
    new Response('{}', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );

beforeEach(() => {
  auth.getSession.mockReset().mockResolvedValue({ data: null });
  auth.anonymous.mockReset().mockResolvedValue({ data: {}, error: null });
  vi.stubGlobal('fetch', vi.fn(ok));
});

describe('api: guests are made on the first change', () => {
  it('makes one guest for changes sent at once, before sending them', async () => {
    const { api, onGuestStarted } = await load();
    let release = () => undefined as void;
    auth.anonymous.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve({ data: {}, error: null });
      }),
    );
    const started = vi.fn();
    onGuestStarted(started);
    const sends = ['/lists/ongoing/items', '/recipes', '/plan'].map((path) =>
      api(path, z.unknown(), { method: 'POST', body: '{}' }),
    );
    await Promise.resolve();
    // Nothing goes until there's a session.
    expect(fetch).not.toHaveBeenCalled();
    release();
    await Promise.all(sends);
    expect(auth.anonymous).toHaveBeenCalledTimes(1);
    expect(started).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(3);
    // Later changes use the session there is.
    await api('/plan', z.unknown(), { method: 'POST', body: '{}' });
    expect(auth.anonymous).toHaveBeenCalledTimes(1);
  });

  it('never makes a guest to read', async () => {
    const { api } = await load();
    await api('/recipes', z.unknown());
    await api('/items/preview', z.unknown(), {
      method: 'POST',
      body: '{}',
      readOnly: true,
    });
    expect(auth.getSession).not.toHaveBeenCalled();
    expect(auth.anonymous).not.toHaveBeenCalled();
  });

  it('uses a session it finds instead of making a guest', async () => {
    const { api } = await load();
    auth.getSession.mockResolvedValue({ data: { session: { id: 's' } } });
    await api('/recipes', z.unknown(), { method: 'POST', body: '{}' });
    expect(auth.anonymous).not.toHaveBeenCalled();
  });

  it('makes no guest once signed in', async () => {
    const { api, setSignedIn } = await load();
    setSignedIn(true);
    await api('/recipes', z.unknown(), { method: 'DELETE' });
    expect(auth.getSession).not.toHaveBeenCalled();
  });

  it('fails the change when guests are refused, and tries again next time', async () => {
    const { ApiError, api } = await load();
    auth.anonymous.mockResolvedValueOnce({
      data: null,
      error: { status: 403, message: 'Sign in or create an account' },
    });
    const refused = api('/recipes', z.unknown(), { method: 'POST' });
    await expect(refused).rejects.toBeInstanceOf(ApiError);
    await expect(refused).rejects.toMatchObject({ status: 403 });
    expect(fetch).not.toHaveBeenCalled();
    await api('/recipes', z.unknown(), { method: 'POST' });
    expect(auth.anonymous).toHaveBeenCalledTimes(2);
  });

  it('treats no connection as a change to retry, not a refusal', async () => {
    const { ApiError, api } = await load();
    auth.anonymous.mockResolvedValueOnce({
      data: null,
      error: { status: 0, message: 'Failed to fetch' },
    });
    const error = await api('/lists/ongoing/items', z.unknown(), {
      method: 'POST',
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ApiError);
  });
});
