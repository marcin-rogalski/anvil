import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, Notification } from 'electron';
import { ipcChannels } from '@anvil/sdk';
import type { IpcEventName, IpcEventPayload } from '@anvil/sdk';
import { notificationFrom } from './approvalNotification';
import { startShell } from './shell';
import type { RunningShell } from './shell';

const windows = new Set<BrowserWindow>();

const pushEvent = (event: IpcEventName, payload: IpcEventPayload<IpcEventName>): void => {
  if ('fact' in payload) {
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

const createWindow = (): void => {
  const window = new BrowserWindow({
    width: 1024,
    height: 768,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.mjs'),
      // electron-vite emits the preload as ESM, which a sandboxed preload cannot load;
      // the bridge stays isolated by contextIsolation regardless. Epic 19 revisits.
      sandbox: false,
    },
  });
  windows.add(window);
  window.on('closed', () => windows.delete(window));
  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  if (devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(`${app.getAppPath()}/out/renderer/index.html`);
  }
};

let shell: RunningShell | undefined;
let quitting = false;

app.on('will-quit', (event) => {
  if (quitting) return;
  quitting = true;
  event.preventDefault();
  void shell?.stop().finally(() => app.exit(0));
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

void app.whenReady().then(async () => {
  try {
    const paths = resolvePaths();
    shell = await startShell({
      ...paths,
      // The asar cannot change, so a packaged shell watches only what a user can drop into.
      watchRoots: app.isPackaged ? [paths.externalRoot] : undefined,
      onEvent: pushEvent,
    });
  } catch (error) {
    console.error('shell: startup failed:', error);
    app.exit(1);
    return;
  }
  // Registered before the first window exists, so a renderer that loads immediately
  // never invokes a channel main has not taken yet.
  for (const channel of Object.keys(ipcChannels)) {
    ipcMain.handle(channel, (_event, request) => shell?.handle(channel, request));
  }
  createWindow();
});
