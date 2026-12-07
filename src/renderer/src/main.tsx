import { createRoot } from 'react-dom/client';
import '@anvil/ui/tokens.css';
import './app.css';
import { App } from './App';
import { registerIpcBridge } from './ipc';
import { loadAppPreferences } from './shell/appPreferences';
import { loadSystemStatus } from './shell/systemStatus';

const container = document.getElementById('root');
if (!container) throw new Error('index.html is missing #root');

registerIpcBridge();
// The footer shows nothing until the status arrives, so the first render does not wait for it.
void loadSystemStatus().catch((error: unknown) =>
  console.error('system status: not loaded:', error),
);
// The first paint waits for the stored theme; a failed read paints the defaults.
void loadAppPreferences()
  .catch((error: unknown) => console.error('preferences: not loaded:', error))
  .finally(() => createRoot(container).render(<App />));
