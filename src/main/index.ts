import { app, BrowserWindow } from 'electron';

const createWindow = (): void => {
  const window = new BrowserWindow({ width: 1024, height: 768 });
  const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(`${app.getAppPath()}/out/renderer/index.html`);
  }
};

void app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
