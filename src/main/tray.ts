import { Menu, Tray, app, nativeImage } from 'electron';
import type { NativeImage } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TrayState } from './trayStatus';

export interface TrayActions {
  open(): void;
  settings(): void;
  quit(): void;
}

export interface TrayHandle {
  show(state: TrayState): void;
  destroy(): void;
}

const tooltipFor = (state: TrayState): string => {
  if (state === 'pending') return 'Anvil — approvals are waiting';
  if (state === 'active') return 'Anvil — a flow is running';
  return 'Anvil';
};

export function createTray(actions: TrayActions): TrayHandle {
  const icons = new Map<TrayState, NativeImage>();
  const iconFor = (state: TrayState): NativeImage => {
    const cached = icons.get(state);
    if (cached !== undefined) return cached;
    // The 44 px source is 22 pt at 2x; the scale factor keeps it crisp on both displays.
    const image = nativeImage.createFromBuffer(
      readFileSync(join(app.getAppPath(), 'build', 'tray', `${state}.png`)),
      { scaleFactor: 2 },
    );
    image.setTemplateImage(true);
    icons.set(state, image);
    return image;
  };

  const tray = new Tray(iconFor('idle'));
  tray.setToolTip(tooltipFor('idle'));
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Anvil', click: actions.open },
      { label: 'Settings…', click: actions.settings },
      { type: 'separator' },
      { label: 'Quit Anvil', click: actions.quit },
    ]),
  );

  return {
    show(state) {
      tray.setImage(iconFor(state));
      tray.setToolTip(tooltipFor(state));
    },
    destroy() {
      tray.destroy();
    },
  };
}
