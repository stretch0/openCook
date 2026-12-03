import { useCallback, useEffect, useMemo, useState } from 'react';

const PREFIX = 'opencook:shop:';

function read(key: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved)
      ? saved.filter((x) => typeof x === 'string')
      : [];
  } catch {
    // Nothing saved, or storage is off.
    return [];
  }
}

function write(key: string, ids: string[]) {
  try {
    if (ids.length) localStorage.setItem(key, JSON.stringify(ids));
    else localStorage.removeItem(key);
  } catch {
    // Private mode: kept for this visit only.
  }
}

/**
 * What's been ticked on this shop, before it's finished. Kept on the device
 * so leaving shopping mode, a reload or losing signal keeps the trolley;
 * nothing counts as bought until the shop is finished.
 */
export function useShopTicks(listId: string, onList: string[] | undefined) {
  const key = PREFIX + listId;
  const [ticked, setTicked] = useState<string[]>(() => read(key));

  useEffect(() => write(key, ticked), [key, ticked]);

  const toggle = useCallback(
    (id: string, on: boolean) =>
      setTicked((t) =>
        on ? (t.includes(id) ? t : [...t, id]) : t.filter((x) => x !== id),
      ),
    [],
  );
  const clear = useCallback(() => setTicked([]), []);
  // Lines someone else bought or took off meanwhile drop out of the trolley.
  const live = useMemo(
    () => (onList ? ticked.filter((id) => onList.includes(id)) : ticked),
    [ticked, onList],
  );
  return { ticked: live, toggle, clear };
}

/** Signing out: no half-finished shops are left on the device. */
export function forgetShopTicks() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch {
    // Storage is off: nothing was kept.
  }
}
