const STORAGE_KEY = 'anvil.lastSurfaceId';

export function findLastSurfaceId(): string | undefined {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveLastSurfaceId(id: string): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, id);
  } catch {
    // The last surface is a convenience; a blocked store only loses it.
  }
}
