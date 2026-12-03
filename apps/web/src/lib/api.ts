import type { z } from 'zod';
import { authClient } from './auth-client';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Guests: people can use openCook without signing up. Reading needs no
 * session (the API answers with empty screens); the first change does. So
 * this is the one place a guest is made: any request that changes something,
 * sent without a session, first waits for `ensureSession`, which signs in
 * as a guest (Better Auth's anonymous plugin) once, however many changes
 * are waiting for it. That covers the offline list queue too: its changes
 * only send when there's a connection (TanStack pauses them otherwise), and
 * each goes through `api`.
 */

/** Whether there's a session: known from `useMe`, or found out here. */
let session: boolean | undefined;
/** The one guest sign-in in flight, which every waiting change shares. */
let starting: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** Called by `useMe` and on signing in or out. */
export function setSignedIn(signedIn: boolean) {
  session = signedIn;
}

/** Runs `fn` whenever someone becomes a guest, e.g. to refetch everything. */
export function onGuestStarted(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function startGuest() {
  const current = await authClient.getSession();
  if (current.data?.session) {
    session = true;
    return;
  }
  const { error } = await authClient.signIn.anonymous();
  if (error) {
    // No status: no connection, so it's tried again later like any change.
    throw error.status
      ? new ApiError(
          error.status,
          error.message ?? 'Sign in or create an account to save things here.',
        )
      : new Error(error.message ?? 'Could not reach openCook');
  }
  session = true;
  for (const fn of listeners) fn();
}

/** A session to make a change with: the one there is, or a new guest. */
export function ensureSession(): Promise<void> {
  if (session) return Promise.resolve();
  if (!starting) {
    starting = startGuest().finally(() => {
      starting = null;
    });
  }
  return starting;
}

export type ApiInit = RequestInit & {
  /**
   * A POST that only reads (e.g. previewing items), so it doesn't make
   * anyone a guest.
   */
  readOnly?: boolean;
};

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Calls the openCook API and validates the response with `schema`. */
export async function api<T extends z.ZodType>(
  path: string,
  schema: T,
  { readOnly, ...init }: ApiInit = {},
): Promise<z.infer<T>> {
  if (!readOnly && !READS.has((init.method ?? 'GET').toUpperCase())) {
    await ensureSession();
  }
  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      // FormData sets its own multipart content type.
      ...(typeof init.body === 'string'
        ? { 'content-type': 'application/json' }
        : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    // The session ended (signed out elsewhere, expired): find out afresh
    // next time rather than trusting what we knew.
    if (res.status === 401) session = undefined;
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ?? res.statusText);
  }
  return schema.parse(res.status === 204 ? undefined : await res.json());
}
