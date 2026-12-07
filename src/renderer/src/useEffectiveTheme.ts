import { useSyncExternalStore } from 'react';
import type { ThemeName } from '@anvil/ui';
import type { AppPreferencesDto } from '@anvil/sdk';

type StoredTheme = AppPreferencesDto['theme'];

const DARK_QUERY = '(prefers-color-scheme: dark)';

const subscribe = (onChange: () => void): (() => void) => {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

const getSnapshot = (): boolean => window.matchMedia(DARK_QUERY).matches;

/** Resolves the stored theme: 'system' reads the OS and follows its changes, and a
 * concrete choice stays itself whatever the OS says. */
export function useEffectiveTheme(storedTheme: StoredTheme): ThemeName {
  const prefersDark = useSyncExternalStore(subscribe, getSnapshot);
  if (storedTheme !== 'system') return storedTheme;
  return prefersDark ? 'dark' : 'light';
}
