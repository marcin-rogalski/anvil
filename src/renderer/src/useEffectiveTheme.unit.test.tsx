// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffectiveTheme } from './useEffectiveTheme';

type StoredTheme = 'system' | 'dark' | 'light' | 'high-contrast';

let changeHandler: ((event: unknown) => void) | undefined;
let osPrefersDark = false;
let container: HTMLDivElement;
let root: Root;

function Harness({ stored }: { stored: StoredTheme }) {
  const theme = useEffectiveTheme(stored);
  return <output data-testid="theme">{theme}</output>;
}

const renderTheme = async (stored: StoredTheme): Promise<string | undefined> => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Harness stored={stored} />));
  return container.querySelector('[data-testid="theme"]')?.textContent;
};

const setOsTheme = (prefersDark: boolean) => {
  osPrefersDark = prefersDark;
};

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  changeHandler = undefined;
  osPrefersDark = false;
  window.matchMedia = vi.fn((query: string) => {
    if (query !== '(prefers-color-scheme: dark)') {
      throw new Error(`unexpected media query ${query}`);
    }
    return {
      get matches() {
        return osPrefersDark;
      },
      media: query,
      addEventListener: (_: string, handler: (event: unknown) => void) => {
        changeHandler = handler;
      },
      removeEventListener: () => {
        changeHandler = undefined;
      },
    };
  }) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useEffectiveTheme', () => {
  it('resolves the system theme from the OS', async () => {
    expect(await renderTheme('system')).toBe('light');
    setOsTheme(true);
    expect(await renderTheme('system')).toBe('dark');
  });

  it('follows an OS change while the system theme is stored', async () => {
    await renderTheme('system');
    setOsTheme(true);
    await act(async () => changeHandler?.({}));
    expect(container.querySelector('[data-testid="theme"]')?.textContent).toBe('dark');
  });

  it('keeps a concrete theme whatever the OS says', async () => {
    expect(await renderTheme('dark')).toBe('dark');
    expect(await renderTheme('high-contrast')).toBe('high-contrast');
    setOsTheme(true);
    expect(await renderTheme('dark')).toBe('dark');
  });
});
