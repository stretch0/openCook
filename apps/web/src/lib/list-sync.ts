import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import {
  type Mutation,
  MutationObserver,
  type Query,
  type QueryClient,
  dehydrate,
  onlineManager,
  skipToken,
  useIsMutating,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type PersistedClient,
  persistQueryClient,
  persistQueryClientSave,
} from '@tanstack/react-query-persist-client';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { z } from 'zod';
import {
  type AddedListItem,
  IDEMPOTENCY_HEADER,
  type UpdateListItem,
  addedListItemSchema,
} from '@opencook/schemas';
import { ApiError, api } from './api';
import {
  type ListChange,
  afterFailure,
  cancels,
  isLocalLine,
  localLineId,
  newKey,
  retryDelay,
} from './list-queue';

/**
 * Shopping-list changes are TanStack Query mutations under one key, run one
 * at a time in order (a scope). Offline they pause; the waiting ones, the
 * lists and the ids of lines added offline are persisted per person to
 * localStorage, restored when the app starts and resumed when there's a
 * connection. The screen lays the waiting mutations over the last list
 * fetched (`applyChanges`), so they show after a restart too.
 *
 * Resending is safe. Adds carry an Idempotency-Key, made with the change
 * and kept in its variables, so the server answers a resend with its first
 * reply; ticks, edits and removals say what the line should end up as.
 */

export const LIST_CHANGE = ['list-change'];
/** Lines added offline, by their real id once the server has them. */
const LINES = ['list-lines'];
type Lines = Record<string, string>;
const NO_LINES: Lines = {};
/** Change when ListChange changes shape: older saved changes are dropped. */
const BUSTER = 'list-change-1';
/** As long as the service worker keeps the lists. */
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const persisted = new Set(['list', 'lists', LINES[0]]);

const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : undefined);
const changeOf = (m: Pick<Mutation, 'state'>) =>
  m.state.variables as ListChange;

/** Sets up the list changes on the app's client, before anything restores. */
export function registerListChanges(queryClient: QueryClient) {
  queryClient.setQueryDefaults(LINES, {
    gcTime: Infinity,
    staleTime: Infinity,
  });
  queryClient.setMutationDefaults(LIST_CHANGE, {
    mutationFn: (change: ListChange) => sendChange(queryClient, change),
    // In order, so an add has its real id before later changes to it go.
    scope: { id: 'list-change' },
    retry: (_, error) => afterFailure(statusOf(error)) === 'retry',
    retryDelay,
    // Still pending, so still shown, until the list has caught up.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['list'] }),
        queryClient.invalidateQueries({ queryKey: ['lists'] }),
      ]),
  });
}

/** Sends one change, pointing it at the real line if it was added offline. */
async function sendChange(
  queryClient: QueryClient,
  change: ListChange,
): Promise<AddedListItem[] | undefined> {
  const list = `/lists/${encodeURIComponent(change.listId)}`;
  if (change.kind === 'add') {
    const added = await api(`${list}/items`, z.array(addedListItemSchema), {
      method: 'POST',
      headers: { [IDEMPOTENCY_HEADER]: change.key },
      body: JSON.stringify({ items: [change.entry] }),
    });
    const real = added[0]?.listItem.id;
    if (real) {
      queryClient.setQueryData<Lines>(LINES, (lines) =>
        Object.fromEntries(
          [...Object.entries(lines ?? {}), [change.lineId, real]].slice(-100),
        ),
      );
    }
    return added;
  }
  const lineId =
    queryClient.getQueryData<Lines>(LINES)?.[change.lineId] ?? change.lineId;
  // Its add was refused, so there's nothing to change.
  if (isLocalLine(lineId)) throw new ApiError(404, 'Not on this list');
  const line = `${list}/items/${encodeURIComponent(lineId)}`;
  if (change.kind === 'check') {
    await api(`${list}/check`, z.unknown(), {
      method: 'POST',
      body: JSON.stringify({ ids: [lineId], checked: change.checked }),
    });
  } else if (change.kind === 'update') {
    await api(line, z.unknown(), {
      method: 'PATCH',
      body: JSON.stringify(change.patch),
    });
  } else {
    await api(line, z.undefined(), { method: 'DELETE' });
  }
  return undefined;
}

function browserStorage() {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/**
 * A change cut off mid-send may have reached the server: it is sent again
 * when the app restarts, and never cancelled out (see `queueListChange`).
 */
function deserialize(raw: string): PersistedClient {
  const client = JSON.parse(raw) as PersistedClient;
  for (const m of client.clientState.mutations) {
    if (!m.state.isPaused) {
      m.state = {
        ...m.state,
        isPaused: true,
        failureCount: Math.max(1, m.state.failureCount),
      };
    }
  }
  return client;
}

/**
 * Restores someone's waiting changes and keeps saving them until the
 * returned function is called, which takes them off the client too.
 */
export function persistListChanges(
  queryClient: QueryClient,
  userId: string,
  storage: Storage | undefined = browserStorage(),
) {
  let live = true;
  /** Restored, so saving can't overwrite changes not yet read back. */
  let ready = false;
  const key = `opencook:list-changes:${userId}`;
  const persister = createAsyncStoragePersister({
    storage,
    key,
    // Saved straight away, so a change survives closing the app at once.
    throttleTime: 0,
    deserialize,
  });
  const options = {
    queryClient,
    // A restore that finishes after we stopped (React's StrictMode runs
    // effects twice) must not add the same changes again.
    persister: {
      ...persister,
      restoreClient: async () => {
        const client = await persister.restoreClient();
        return live ? client : undefined;
      },
    },
    buster: BUSTER,
    maxAge: MAX_AGE,
    dehydrateOptions: {
      shouldDehydrateMutation: (m: Mutation) =>
        m.options.mutationKey?.[0] === LIST_CHANGE[0] &&
        m.state.status === 'pending',
      shouldDehydrateQuery: (q: Query) =>
        q.state.status === 'success' && persisted.has(String(q.queryKey[0])),
    },
  };
  // The persister saves a moment after each change. A reload, or closing
  // the app, straight after a tap can come first, losing that change, so
  // also save at once when the page goes away.
  const saveNow = () => {
    if (!live || !ready || !storage) return;
    try {
      const client: PersistedClient = {
        buster: BUSTER,
        timestamp: Date.now(),
        clientState: dehydrate(queryClient, options.dehydrateOptions),
      };
      storage.setItem(key, JSON.stringify(client));
    } catch {
      // Storage full or blocked: the persister's own save may still work.
    }
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') saveNow();
  };
  const page = typeof window === 'undefined' ? undefined : window;
  page?.addEventListener('pagehide', saveNow);
  page?.document.addEventListener('visibilitychange', onHidden);

  const [unsubscribe, restored] = persistQueryClient(options);
  restored
    .then(() => {
      if (!live) return;
      ready = true;
      // Anything changed while restoring.
      void persistQueryClientSave(options);
      // Back online later, QueryClient resumes paused mutations by itself.
      return queryClient.resumePausedMutations();
    })
    .catch(() => undefined);
  return () => {
    live = false;
    page?.removeEventListener('pagehide', saveNow);
    page?.document.removeEventListener('visibilitychange', onHidden);
    unsubscribe();
    const cache = queryClient.getMutationCache();
    for (const m of cache.findAll({ mutationKey: LIST_CHANGE })) {
      cache.remove(m);
    }
    queryClient.removeQueries({ queryKey: LINES });
  };
}

/**
 * Makes a change: shown at once, sent when it can be. For an add, the
 * promise gives the server's answer (for "Did you mean…?"), and is rejected
 * if the server refuses it.
 */
export function queueListChange(
  queryClient: QueryClient,
  change: ListChange,
): Promise<AddedListItem[] | undefined> {
  const cache = queryClient.getMutationCache();
  const unsent = cache.findAll({
    mutationKey: LIST_CHANGE,
    status: 'pending',
    predicate: (m) => m.state.isPaused && m.state.failureCount === 0,
  });
  const earlier = cancels(unsent.map(changeOf), change);
  if (earlier) {
    for (const m of unsent) if (changeOf(m) === earlier) cache.remove(m);
    return Promise.resolve(undefined);
  }
  const observer = new MutationObserver<
    AddedListItem[] | undefined,
    Error,
    ListChange
  >(queryClient, { mutationKey: LIST_CHANGE });
  // Let the cache forget it once it's done.
  return observer.mutate(change).finally(() => observer.reset());
}

/** Keeps the waiting changes while someone is signed in. Mount once. */
export function useListSync(userId: string | undefined) {
  const queryClient = useQueryClient();
  useEffect(
    () => (userId ? persistListChanges(queryClient, userId) : undefined),
    [userId, queryClient],
  );
}

/** Changes not yet sent (or sent, until the list is refetched), in order. */
export function useWaitingChanges() {
  const changes = useMutationState({
    filters: { mutationKey: LIST_CHANGE, status: 'pending' },
    select: changeOf,
  });
  const { data: lines = NO_LINES } = useQuery<Lines>({
    queryKey: LINES,
    queryFn: skipToken,
  });
  return { changes, lines };
}

const subscribeOnline = (listener: () => void) =>
  onlineManager.subscribe(listener);
const isOnline = () => onlineManager.isOnline();

export function useSyncState() {
  const waiting = useIsMutating({ mutationKey: LIST_CHANGE });
  const online = useSyncExternalStore(subscribeOnline, isOnline, isOnline);
  return { waiting, online };
}

const noop = () => undefined;

/** Changes to a list, made at once on screen and sent when there's signal. */
export function useListChanges(listId: string) {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const stamp = () => ({
      key: newKey(),
      listId,
      at: new Date().toISOString(),
    });
    const queue = (change: ListChange) => queueListChange(queryClient, change);
    return {
      /** "2 x milk". Resolves with the server's answer once sent. */
      add: (entry: string) => {
        const s = stamp();
        return queue({ ...s, kind: 'add', entry, lineId: localLineId(s.key) });
      },
      check: (lineId: string, checked: boolean) =>
        void queue({ ...stamp(), kind: 'check', lineId, checked }).catch(noop),
      update: (lineId: string, patch: UpdateListItem) =>
        void queue({ ...stamp(), kind: 'update', lineId, patch }).catch(noop),
      remove: (lineId: string) =>
        void queue({ ...stamp(), kind: 'remove', lineId }).catch(noop),
    };
  }, [listId, queryClient]);
}
