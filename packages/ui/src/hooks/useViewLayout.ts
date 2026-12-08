import { useCallback, useState } from 'react';

const KEY_PREFIX = 'anvil.layout.';

// A blocked store loses only the saving: reads and writes both stay inside the guard.
function readStored<T extends object>(key: string, defaults: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw === undefined || raw === null) return defaults;
    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== 'object' || stored === null) return defaults;
    const merged = { ...defaults };
    const record = merged as unknown as Record<string, unknown>;
    for (const field of Object.keys(defaults)) {
      const value = (stored as Record<string, unknown>)[field];
      if (typeof value === typeof defaults[field as keyof T]) record[field] = value;
    }
    return merged;
  } catch {
    return defaults;
  }
}

/** A view's window arrangement — column widths, open panels — under `anvil.layout.<viewId>`. */
export function useViewLayout<T extends object>(
  viewId: string,
  defaults: T,
): [T, (change: Partial<T>) => void] {
  const key = `${KEY_PREFIX}${viewId}`;
  const [state, setState] = useState<T>(() => readStored(key, defaults));
  const change = useCallback(
    (patch: Partial<T>) => {
      setState((current) => {
        const next = { ...current, ...patch };
        try {
          globalThis.localStorage?.setItem(key, JSON.stringify(next));
        } catch {
          // Unsaved: the layout holds for this window only.
        }
        return next;
      });
    },
    [key],
  );
  return [state, change];
}
