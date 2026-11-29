import type { APIRequestContext } from '@playwright/test';

/**
 * Signs up through the API, waiting out the auth rate limit: the specs each
 * make their own users, and together they sign up faster than it allows.
 */
export async function signUpRequest(
  request: APIRequestContext,
  options: Parameters<APIRequestContext['post']>[1],
) {
  for (let attempt = 0; ; attempt++) {
    const res = await request.post('/api/auth/sign-up/email', options);
    if (res.status() !== 429 || attempt >= 5) return res;
    const wait = Number(
      res.headers()['x-retry-after'] ?? res.headers()['retry-after'],
    );
    await new Promise((r) =>
      setTimeout(r, (wait > 0 ? wait : 10) * 1000 + 250),
    );
  }
}
