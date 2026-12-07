import { createRoot } from 'react-dom/client';
import '@anvil/ui/tokens.css';
import './app.css';
import { App } from './App';
import { registerIpcBridge } from './ipc';

const container = document.getElementById('root');
if (!container) throw new Error('index.html is missing #root');

registerIpcBridge();
createRoot(container).render(<App />);
