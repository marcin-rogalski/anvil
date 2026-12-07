import { SETTINGS_TAB_ID } from '@anvil/ui';

export type ShortcutKey = Pick<
  KeyboardEvent,
  'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'
>;

const SURFACE_SHORTCUT_LIMIT = 9;

export function findSurfaceIdFromShortcut(
  event: ShortcutKey,
  surfaces: readonly { readonly id: string }[],
): string | undefined {
  if (!event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return undefined;
  if (event.key === ',') return SETTINGS_TAB_ID;
  // AZERTY types & for the 1 key, so the physical digit counts as well as the character.
  const digit = /^\d$/.test(event.key) ? event.key : /^Digit(\d)$/.exec(event.code)?.[1];
  const position = Number(digit);
  if (!Number.isInteger(position) || position < 1 || position > SURFACE_SHORTCUT_LIMIT) {
    return undefined;
  }
  return surfaces[position - 1]?.id;
}

// ⌥ rewrites event.key on macOS (⌥I types ˆ), so the physical key decides.
export function isInspectorShortcut(event: ShortcutKey): boolean {
  return (
    event.metaKey && event.altKey && !event.ctrlKey && !event.shiftKey && event.code === 'KeyI'
  );
}
