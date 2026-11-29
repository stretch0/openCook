/**
 * Who a follow points at: a cook on this instance (by user id) or, later, an
 * ActivityPub actor on another server (by actor URI or @name@host handle).
 */
export type CookRef =
  | { kind: 'local'; id: string }
  | { kind: 'remote'; uri: string }
  | { kind: 'handle'; name: string; host: string };

/** Reads what someone asked to follow. */
export function parseCookRef(ref: string): CookRef {
  const s = ref.trim();
  if (/^https?:\/\//i.test(s)) {
    try {
      return { kind: 'remote', uri: new URL(s).href };
    } catch {
      // Not a usable URL; treat it as an id, which won't be found.
    }
  }
  const handle = s.match(/^@?([^@\s/]{1,64})@([^@\s/]{1,253})$/);
  if (handle && handle[2].includes('.')) {
    return { kind: 'handle', name: handle[1], host: handle[2].toLowerCase() };
  }
  return { kind: 'local', id: s };
}

/** Where a feed page ended: the last recipe's created time and id. */
export type FeedCursor = { at: number; id: string };

/** Encodes a position in a newest-first feed, for fetching the next page. */
export function feedCursor(createdAt: Date | string, id: string): string {
  return `${new Date(createdAt).getTime()}_${id}`;
}

/** Reads a cursor from feedCursor; null if it's not one. */
export function parseFeedCursor(cursor: string): FeedCursor | null {
  const m = cursor.match(/^(\d{1,15})_([\w-]{1,64})$/);
  return m ? { at: Number(m[1]), id: m[2] } : null;
}

/** "1 follower", "3 followers". */
export function followersLabel(n: number): string {
  return `${n} ${n === 1 ? 'follower' : 'followers'}`;
}
