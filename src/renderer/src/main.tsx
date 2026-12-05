import { createRoot } from 'react-dom/client';
import '@anvil/ui/tokens.css';
import { App } from './App';

const container = document.getElementById('root');
if (!container) throw new Error('index.html is missing #root');

createRoot(container).render(<App />);
