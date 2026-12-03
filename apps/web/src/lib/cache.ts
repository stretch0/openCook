import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query, QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { useSyncExternalStore } from 'react';
import { setSignedIn } from './api';
import { forgetShopTicks } from './shop-ticks';

/**
 * Everything the app has fetched is kept on the device, so opening it shows
 * your recipes, plan and list straight away (even without signal) while
 * TanStack Query refetches anything stale in the background and updates
 * the screen if it changed.
 *
 * The cache belongs to whoever is signed in: it's emptied on signing out,
 * and when someone else signs in on the same device. Shopping-list changes
 * made offline are kept separately, per person (see list-sync.ts).
 */

/** How long anything is kept; also how long queries stay in memory unused. */
export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
/** Change when what's cached changes shape: older caches are dropped. */
const BUSTER = 'cache-1';
const KEY = 'opencook:cache';
const OWNER = 'opencook:cache-owner';

/** Throwaway answers, not worth keeping. */
const SKIP = new Set([
  'shopping-preview',
  'photos',
  'items',
  'invite',
  'oauth-request',
  'admin',
]);

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export const persister = createAsyncStoragePersister({
  storage: storage(),
  key: KEY,
  throttleTime: 1000,
});

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: CACHE_MAX_AGE,
  buster: BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (q: Query) =>
      q.state.status === 'success' &&
      !SKIP.has(String(q.queryKey[0])) &&
      // "Signed out" is always asked afresh, never remembered.
      !(q.queryKey[0] === 'me' && q.state.data == null),
    // Waiting list changes have their own, per-person store.
    shouldDehydrateMutation: () => false,
  },
};

/**
 * Once the saved copy is back: everything in it counts as out of date, so
 * what's on screen is refetched in the background, however recently it
 * was saved.
 */
export function afterRestore(queryClient: QueryClient) {
  return queryClient.invalidateQueries();
}

/** Everything but who's signed in: what someone else mustn't see. */
function forgetData(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
}

/** Whose cache this is; null when nobody's, or storage is unavailable. */
export function cacheOwner(): string | null {
  try {
    return storage()?.getItem(OWNER) ?? null;
  } catch {
    // Private mode and the like: nothing kept, nothing to check.
    return null;
  }
}

const listeners = new Set<() => void>();

/** The cache's owner as React state: re-renders when it's claimed. */
export function useCacheOwner() {
  return useSyncExternalStore((onChange) => {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  }, cacheOwner);
}

/**
 * Called once we know who's signed in (null for nobody): keeps the cache if
 * it's theirs, and empties it otherwise.
 */
export function claimCache(queryClient: QueryClient, userId: string | null) {
  const s = storage();
  const owner = cacheOwner();
  if (owner !== userId) {
    if (owner !== null) forgetData(queryClient);
    try {
      if (userId) s?.setItem(OWNER, userId);
      else s?.removeItem(OWNER);
    } catch {
      // As above.
    }
    for (const l of listeners) l();
  }
}

/** Signing out: nothing of theirs stays on the device. */
export async function forgetCache(queryClient: QueryClient) {
  setSignedIn(false);
  queryClient.clear();
  forgetShopTicks();
  try {
    storage()?.removeItem(OWNER);
  } catch {
    // As above.
  }
  await persister.removeClient();
}
