import { createRoot } from 'react-dom/client';
import '@anvil/ui/tokens.css';
import './canvas.css';
import { Canvas } from './Canvas';

const container = document.getElementById('root');
if (!container) throw new Error('the canvas page is missing #root');

const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
createRoot(container).render(<Canvas initialTheme={prefersLight ? 'light' : 'dark'} />);
