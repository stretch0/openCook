import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { z } from 'zod';
import {
  type AddedListItem,
  IDEMPOTENCY_HEADER,
  type UpdateListItem,
  addedListItemSchema,
  shoppingListSchema,
} from '@opencook/schemas';
import { ApiError, api } from './api';
import {
  type ListChange,
  afterFailure,
  forgetLine,
  localLineId,
  parseQueue,
  queueChange,
  resolveLine,
  retryDelay,
} from './list-queue';

/**
 * The offline queue for shopping-list changes. Each change is saved to
 * localStorage before anything else happens, shown at once (see
 * `applyChanges`), and sent in order when there's a connection: straight
 * away, when the phone comes back online, and when the app starts.
 *
 * Replaying is safe. Adds carry an Idempotency-Key, so the server answers a
 * resend with its first reply; ticks, edits and removals say what the line
 * should end up as, so sending them twice changes nothing. A change to a
 * line someone else deleted comes back 404 and is dropped quietly.
 *
 * localStorage rather than IndexedDB: the queue is a few kilobytes of JSON,
 * read once at start and written whole, and synchronous writes mean a
 * change is saved before the screen shows it.
 */

export type SyncState = {
  /** Waiting to be sent, then sent but not yet refetched, in order. */
  changes: ListChange[];
  /** How many haven't reached the server yet. */
  waiting: number;
  online: boolean;
  /** Offline lines the server has, by their real id. */
  added: ReadonlyMap<string, string>;
};

type Pending = {
  resolve: (r: AddedListItem[]) => void;
  reject: (e: unknown) => void;
};

const storageKey = (userId: string) => `opencook:list-changes:${userId}`;

/** A random key; works where crypto.randomUUID doesn't (plain http). */
export function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function isOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export class ListSync {
  private userId: string | null = null;
  private queryClient: QueryClient | null = null;
  private queue: ListChange[] = [];
  /** Sent, kept on screen until the list is refetched. */
  private settling: ListChange[] = [];
  private added = new Map<string, string>();
  private sending: string | undefined;
  private flushing = false;
  private attempts = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending = new Map<string, Pending>();
  private listeners = new Set<() => void>();
  private state: SyncState = {
    changes: [],
    waiting: 0,
    online: true,
    added: this.added,
  };

  constructor(
    private send: (
      change: ListChange,
    ) => Promise<AddedListItem[] | void> = sendChange,
    private storage: () => Storage | undefined = () =>
      typeof localStorage === 'undefined' ? undefined : localStorage,
  ) {
    this.state = { ...this.state, online: isOnline() };
  }

  /** Starts syncing for a signed-in person. Returns a function to stop. */
  start(userId: string, queryClient: QueryClient) {
    this.userId = userId;
    this.queryClient = queryClient;
    this.queue = this.load();
    this.settling = [];
    this.attempts = 0;
    this.emit();
    const online = () => {
      this.attempts = 0;
      this.emit();
      void this.flush();
    };
    const offline = () => this.emit();
    // Another tab changed the queue (it may have sent some of it).
    const storage = (e: StorageEvent) => {
      if (e.key !== storageKey(userId) || this.flushing) return;
      this.queue = parseQueue(e.newValue);
      this.emit();
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    window.addEventListener('storage', storage);
    void this.flush();
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      window.removeEventListener('storage', storage);
      clearTimeout(this.timer);
      if (this.userId === userId) {
        this.userId = null;
        this.queue = [];
        this.settling = [];
        this.emit();
      }
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  /**
   * Saves a change and sends it when it can. For an add, the promise gives
   * the server's answer (for "Did you mean…?") once it has one, and is
   * rejected if the server refuses it.
   */
  enqueue(change: ListChange): Promise<AddedListItem[] | undefined> {
    this.queue = queueChange(this.queue, change, this.sending);
    this.save();
    this.emit();
    const answer =
      change.kind === 'add'
        ? new Promise<AddedListItem[]>((resolve, reject) =>
            this.pending.set(change.key, { resolve, reject }),
          )
        : Promise.resolve(undefined);
    void this.flush();
    return answer;
  }

  /** Sends what's waiting, oldest first, until it's done or can't. */
  async flush(): Promise<void> {
    if (this.flushing || !this.userId) return;
    this.flushing = true;
    clearTimeout(this.timer);
    let sent = false;
    try {
      while (this.queue.length && this.userId && isOnline()) {
        const change = this.queue[0];
        this.sending = change.key;
        let result: AddedListItem[] | void = undefined;
        let failed: unknown;
        try {
          result = await this.send(change);
        } catch (e) {
          failed = e;
        } finally {
          this.sending = undefined;
        }
        const status = failed instanceof ApiError ? failed.status : undefined;
        if (failed !== undefined && afterFailure(status) === 'retry') {
          this.retryLater();
          break;
        }
        this.attempts = 0;
        sent = true;
        this.queue = this.queue.filter((c) => c.key !== change.key);
        const waiter = this.pending.get(change.key);
        this.pending.delete(change.key);
        if (change.kind === 'add') {
          const real = result ? result[0]?.listItem.id : undefined;
          if (real) {
            this.queue = resolveLine(this.queue, change.lineId, real);
            this.added.set(change.lineId, real);
          } else {
            this.queue = forgetLine(this.queue, change.lineId);
          }
          if (failed !== undefined) waiter?.reject(failed);
          else waiter?.resolve(result as AddedListItem[]);
        }
        if (failed === undefined) this.settling.push(change);
        this.save();
        this.emit();
      }
    } finally {
      this.flushing = false;
    }
    if (sent) await this.refresh();
    // Something was queued while the last refetch ran.
    if (this.queue.length && isOnline() && !this.timer) void this.flush();
  }

  private async refresh() {
    const qc = this.queryClient;
    if (qc) {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['list'] }),
        qc.invalidateQueries({ queryKey: ['lists'] }),
      ]);
    }
    if (this.flushing) return;
    this.settling = [];
    this.emit();
  }

  private retryLater() {
    clearTimeout(this.timer);
    const delay = retryDelay(this.attempts++);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, delay);
  }

  private load() {
    if (!this.userId) return [];
    try {
      return parseQueue(
        this.storage()?.getItem(storageKey(this.userId)) ?? null,
      );
    } catch {
      return [];
    }
  }

  private save() {
    if (!this.userId) return;
    try {
      const store = this.storage();
      if (!store) return;
      if (this.queue.length) {
        store.setItem(storageKey(this.userId), JSON.stringify(this.queue));
      } else {
        store.removeItem(storageKey(this.userId));
      }
    } catch {
      // Storage full or blocked: the change still goes while the app is open.
    }
  }

  private emit() {
    this.state = {
      changes: [...this.settling, ...this.queue],
      waiting: this.queue.length,
      online: isOnline(),
      added: this.added,
    };
    for (const l of this.listeners) l();
  }
}

/** Sends one change to the API. */
export function sendChange(
  change: ListChange,
): Promise<AddedListItem[] | void> {
  const list = `/lists/${encodeURIComponent(change.listId)}`;
  if (change.kind === 'add') {
    return api(`${list}/items`, z.array(addedListItemSchema), {
      method: 'POST',
      headers: { [IDEMPOTENCY_HEADER]: change.key },
      body: JSON.stringify({ items: [change.entry] }),
    });
  }
  const line = `${list}/items/${encodeURIComponent(change.lineId)}`;
  switch (change.kind) {
    case 'check':
      return api(`${list}/check`, shoppingListSchema, {
        method: 'POST',
        body: JSON.stringify({ ids: [change.lineId], checked: change.checked }),
      }).then(() => undefined);
    case 'update':
      return api(line, z.unknown(), {
        method: 'PATCH',
        body: JSON.stringify(change.patch),
      }).then(() => undefined);
    case 'remove':
      return api(line, z.undefined(), { method: 'DELETE' });
  }
}

export const listSync = new ListSync();

/** Runs the queue while someone is signed in. Mount once, near the top. */
export function useListSync(userId: string | undefined) {
  const queryClient = useQueryClient();
  useEffect(
    () => (userId ? listSync.start(userId, queryClient) : undefined),
    [userId, queryClient],
  );
}

export function useSyncState() {
  return useSyncExternalStore(
    listSync.subscribe,
    listSync.getState,
    listSync.getState,
  );
}

/** Changes to a list, made at once on screen and sent when there's signal. */
export function useListChanges(listId: string) {
  const stamp = useCallback(
    () => ({ key: newKey(), listId, at: new Date().toISOString() }),
    [listId],
  );
  return useMemo(
    () => ({
      /** "2 x milk". Resolves with the server's answer once sent. */
      add: (entry: string) => {
        const s = stamp();
        return listSync.enqueue({
          ...s,
          kind: 'add',
          entry,
          lineId: localLineId(s.key),
        });
      },
      check: (lineId: string, checked: boolean) =>
        void listSync.enqueue({ ...stamp(), kind: 'check', lineId, checked }),
      update: (lineId: string, patch: UpdateListItem) =>
        void listSync.enqueue({ ...stamp(), kind: 'update', lineId, patch }),
      remove: (lineId: string) =>
        void listSync.enqueue({ ...stamp(), kind: 'remove', lineId }),
    }),
    [stamp],
  );
}
