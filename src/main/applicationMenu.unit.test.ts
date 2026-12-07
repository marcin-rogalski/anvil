import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it } from 'vitest';
import { createApplicationMenuTemplate } from './applicationMenu';

const flatten = (items: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions[] =>
  items.flatMap((item) => [item, ...(Array.isArray(item.submenu) ? flatten(item.submenu) : [])]);

describe('createApplicationMenuTemplate', () => {
  it('leaves ⌥⌘I to the renderer, which opens the inspector with it', () => {
    const accelerators = flatten(createApplicationMenuTemplate()).map((item) => item.accelerator);
    expect(accelerators).not.toContain('Alt+Command+I');
    expect(accelerators).not.toContain('Alt+CommandOrControl+I');
  });

  it('keeps DevTools reachable on ⌥⌘J', () => {
    const devTools = flatten(createApplicationMenuTemplate()).find(
      (item) => item.role === 'toggleDevTools',
    );
    expect(devTools?.accelerator).toBe('Alt+Command+J');
  });
});
