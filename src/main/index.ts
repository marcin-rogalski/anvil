import { dirname, join } from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  Notification,
  shell as electronShell,
} from 'electron';
import { ipcChannels } from '@anvil/sdk';
import type { IpcEventName, IpcEventPayload } from '@anvil/sdk';
import { notificationFrom } from './approvalNotification';
import { ElectronLoginItemStore } from './ElectronLoginItemStore';
import { isOpenedAtLogin } from './openedAtLogin';
import { startShell } from './shell';
import type { CrashDetails, RunningShell } from './shell';
import { createApplicationMenuTemplate } from './applicationMenu';
import { createTray } from './tray';
import type { TrayHandle } from './tray';
import { TrayStatus } from './trayStatus';

// A redirected database takes the window's storage with it, so a test run never reads
// or writes the user's real renderer storage.
if (process.env.ANVIL_DB_PATH !== undefined) {
  app.setPath('userData', join(dirname(process.env.ANVIL_DB_PATH), 'user-data'));
}

const windows = new Set<BrowserWindow>();
const isOffscreen = process.env.ANVIL_OFFSCREEN_WINDOWS === '1';
const OFFSCREEN_X_PX = -32_000;

const revealWindow = (window: BrowserWindow): void => {
  if (isOffscreen) window.showInactive();
  else window.show();
};
const trayStatus = new TrayStatus();
let tray: TrayHandle | undefined;

const pushEvent = (event: IpcEventName, payload: IpcEventPayload<IpcEventName>): void => {
  if ('fact' in payload) {
    trayStatus.record(payload.fact);
    tray?.show(trayStatus.state);
    const notification = notificationFrom(payload.fact);
    if (notification !== undefined) {
      new Notification(notification);
    }
  }
  for (const window of windows) {
    if (!window.isDestroyed()) {
      window.webContents.send('anvil:event', { event, payload });
    }
  }
};

function resolveWebhookPort(): number | undefined {
  const raw = process.env.ANVIL_WEBHOOK_PORT;
  if (raw === undefined) return undefined;
  const port = Number.parseInt(raw, 10);
  if (!Number.isInteger(port) || port < 0) {
    throw new Error(`ANVIL_WEBHOOK_PORT is not a port: "${raw}"`);
  }
  return port;
}

function resolvePaths(): {
  dbPath: string;
  firstPartyRoot: string;
  externalRoot: string;
  approvalConfigPath: string;
  interruptPolicyPath: string;
  webhookPort: number | undefined;
  mcpToken: string | undefined;
} {
  return {
    dbPath: process.env.ANVIL_DB_PATH ?? join(app.getPath('userData'), 'anvil.db'),
    firstPartyRoot:
      process.env.ANVIL_FIRST_PARTY_EXTENSIONS ?? join(app.getAppPath(), 'extensions'),
    externalRoot:
      process.env.ANVIL_EXTERNAL_EXTENSIONS ?? join(app.getPath('userData'), 'extensions'),
    approvalConfigPath:
      process.env.ANVIL_APPROVAL_CONFIG ?? join(app.getPath('userData'), 'approval-config.json'),
    interruptPolicyPath:
      process.env.ANVIL_INTERRUPT_POLICY ?? join(app.getPath('userData'), 'interrupt-policy.json'),
    webhookPort: resolveWebhookPort(),
    // The token is opaque: a shared secret for non-local agents, none on loopback.
    mcpToken: process.env.ANVIL_MCP_TOKEN,
  };
}

const createWindow = (settings: boolean): void => {
  const window = new BrowserWindow({
    width: 1024,
    height: 768,
    minWidth: 720,
    minHeight: 480,
    // Shown once the first frame is painted, so a light theme never flashes the dark default.
    show: false,
    // macOS pulls a shown window back onto a display unless it may be larger than the screen.
    ...(isOffscreen ? { x: OFFSCREEN_X_PX, y: 0, enableLargerThanScreen: true } : {}),
    // The renderer's header is the title bar; macOS keeps its traffic lights over it.
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' as const } : {}),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.mjs'),
      // electron-vite emits the preload as ESM, which a sandboxed preload cannot load;
      // the bridge stays isolated by contextIsolation regardless. Epic 19 revisits.
      sandbox: false,
      // An off-screen window counts as occluded, and a throttled one would stop painting.
      backgroundThrottling: !isOffscreen,
    },
  });
  windows.add(window);
  window.once('ready-to-show', () => revealWindow(window));
  // ready-to-show is known to go missing; a finished or failed load must never leave it hidden.
  window.webContents.once('did-finish-load', () => revealWindow(window));
  window.webContents.once('did-fail-load', () => revealWindow(window));
  window.on('closed', () => windows.delete(window));
  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  // The app is one page: a link in any view leaves to the browser, never replaces the app.
  const ownOrigin = devServerUrl === undefined ? 'file://' : new URL(devServerUrl).origin;
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ownOrigin)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(?:https?:\/\/|mailto:)/i.test(url)) void electronShell.openExternal(url);
    return { action: 'deny' };
  });
  // The renderer restarts into an error state of its own making; the core never stopped.
  window.webContents.on('render-process-gone', (_event, details) => {
    if (window.isDestroyed()) return;
    // A renderer that died before its first frame never fires ready-to-show.
    revealWindow(window);
    shell?.recordCrash({ where: 'renderer', reason: details.reason, exitCode: details.exitCode });
    if (devServerUrl) {
      void window.loadURL(`${devServerUrl}#crashed`);
    } else {
      void window.loadFile(`${app.getAppPath()}/out/renderer/index.html`, { hash: 'crashed' });
    }
  });
  if (devServerUrl) {
    void window.loadURL(`${devServerUrl}${settings ? '#settings' : ''}`);
  } else {
    void window.loadFile(
      `${app.getAppPath()}/out/renderer/index.html`,
      settings ? { hash: 'settings' } : undefined,
    );
  }
};

// Reopening reattaches to the core that never stopped; only the window was ever closed.
const showWindow = (settings: boolean): void => {
  const existing = [...windows].find((window) => !window.isDestroyed());
  if (existing === undefined) {
    createWindow(settings);
    return;
  }
  revealWindow(existing);
  if (!isOffscreen) existing.focus();
  if (settings) void existing.webContents.executeJavaScript('window.location.hash = "settings"');
};

let shell: RunningShell | undefined;
let hasStarted = false;
let quitting = false;

app.on('will-quit', (event) => {
  if (quitting) return;
  quitting = true;
  event.preventDefault();
  // A quit during startup finds no shell yet; the exit must still happen.
  void (shell?.stop() ?? Promise.resolve()).finally(() => app.exit(0));
});

// A crash the user cannot see is a silent zombie: the fact lands in the log and the
// dialog names the failure, and the core keeps serving until the user decides.
const reportCrash = (details: CrashDetails): void => {
  shell?.recordCrash(details);
  // A modal opened during quit blocks the exit for good: no window is left to answer it.
  if (quitting) {
    console.error('main: crashed while quitting:', details);
    return;
  }
  dialog.showErrorBox(
    'Anvil crashed',
    `${details.message ?? details.reason ?? 'unknown error'}\n${details.stack ?? ''}`,
  );
};

process.on('uncaughtException', (error) =>
  reportCrash({ where: 'main', message: error.message, stack: error.stack }),
);
process.on('unhandledRejection', (reason) =>
  reportCrash({
    where: 'main',
    message: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  }),
);

const readStartMinimized = async (): Promise<boolean> => {
  try {
    const { preferences } = ipcChannels['preferences.get'].response.parse(
      await shell?.handle('preferences.get', {}),
    );
    return preferences.startMinimized;
  } catch (error) {
    console.error('preferences: not read when deciding a quiet start:', error);
    return false;
  }
};

// Keeping the core resident is the default: a failed read of the preference never quits.
app.on('window-all-closed', () => {
  void (async () => {
    try {
      const { preferences } = ipcChannels['preferences.get'].response.parse(
        await shell?.handle('preferences.get', {}),
      );
      if (!preferences.keepRunningWithWindowsClosed) app.quit();
    } catch (error) {
      console.error('preferences: not read when the last window closed:', error);
    }
  })();
});

// A dock click reopens the window; the first launch also activates, and until startup
// settles startup decides the window, so a login launch stays in the menu bar.
app.on('activate', () => {
  if (!hasStarted) return;
  if (BrowserWindow.getAllWindows().length === 0) createWindow(false);
});

void app.whenReady().then(async () => {
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate(createApplicationMenuTemplate()));
  }
  let running: RunningShell;
  try {
    const paths = resolvePaths();
    running = await startShell({
      ...paths,
      // The asar cannot change, so a packaged shell watches only what a user can drop into.
      watchRoots: app.isPackaged ? [paths.externalRoot] : undefined,
      loginItems: new ElectronLoginItemStore(),
      onEvent: pushEvent,
    });
  } catch (error) {
    console.error('shell: startup failed:', error);
    app.exit(1);
    return;
  }
  shell = running;
  // Registered before the first window exists, so a renderer that loads immediately
  // never invokes a channel main has not taken yet.
  for (const channel of Object.keys(ipcChannels)) {
    ipcMain.handle(channel, (_event, request) => shell?.handle(channel, request));
  }
  try {
    tray = createTray({
      open: () => showWindow(false),
      settings: () => showWindow(true),
      quit: () => app.quit(),
    });
  } catch (error) {
    console.error('tray: not created:', error);
  }
  // Approvals proposed before this start never crossed the event bus; the store does.
  try {
    const approvals = ipcChannels['approvals.list'].response.parse(
      await running.handle('approvals.list', {}),
    );
    trayStatus.seedPendingApprovals(
      approvals.approvals
        .filter((approval) => approval.status === 'pending')
        .map((approval) => approval.id),
    );
  } catch (error) {
    console.error('tray: pending approvals not seeded:', error);
  }
  tray?.show(trayStatus.state);
  // Opened at login or set to start minimized, Anvil waits in the menu bar; without a
  // tray there would be no way in. A failed preference read shows the window: failing
  // safe means visible, never a start the user cannot explain.
  const isQuietStart =
    tray !== undefined &&
    (isOpenedAtLogin({
      platform: process.platform,
      loginItemSettings: app.getLoginItemSettings(),
      argv: process.argv,
    }) ||
      (await readStartMinimized()));
  if (!isQuietStart) createWindow(false);
  hasStarted = true;
});
