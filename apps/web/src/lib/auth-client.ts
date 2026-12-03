import { passkeyClient } from '@better-auth/passkey/client';
import { anonymousClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

export const authClient = createAuthClient({
  basePath: '/api/auth',
  // anonymousClient: guests, made on someone's first change (lib/api.ts).
  plugins: [passkeyClient(), anonymousClient()],
});
