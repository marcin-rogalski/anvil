import type { MenuItemConstructorOptions } from 'electron';

// Electron's default menu binds ⌥⌘I to DevTools; the shell gives it to the inspector drawer,
// so DevTools takes ⌥⌘J, Chrome's console shortcut.
export function createApplicationMenuTemplate(): MenuItemConstructorOptions[] {
  return [
    { role: 'appMenu' },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools', accelerator: 'Alt+Command+J' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
}
