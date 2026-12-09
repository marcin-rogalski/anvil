import { useState } from 'react';
import type { ComponentType } from 'react';
import { FlowDesignerCanvasPage } from '@anvil/flow-designer/canvas';
import { Tabs, ThemeProvider } from '@anvil/ui';
import type { ThemeName } from '@anvil/ui';
import { ChatCanvasPage } from '@anvil/chat-ui/canvas';

interface CanvasPage {
  readonly id: string;
  readonly title: string;
  readonly Page: ComponentType;
}

const PAGES: readonly CanvasPage[] = [
  { id: 'flow-designer', title: 'Flow designer', Page: FlowDesignerCanvasPage },
  { id: 'chat', title: 'Chat', Page: ChatCanvasPage },
];

const THEMES = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
] as const;

const PANEL_ID = 'canvas-page';

export function Canvas({ initialTheme }: { initialTheme: ThemeName }) {
  const [pageId, setPageId] = useState(PAGES[0]?.id ?? '');
  const [theme, setTheme] = useState<ThemeName>(initialTheme);
  const page = PAGES.find((candidate) => candidate.id === pageId) ?? PAGES[0];
  return (
    <ThemeProvider theme={theme}>
      <div className="canvas">
        <header className="canvas-header">
          <Tabs
            tabs={PAGES.map((candidate) => ({ id: candidate.id, label: candidate.title }))}
            value={pageId}
            onChange={setPageId}
            ariaLabel="Canvas pages"
            panelId={PANEL_ID}
          />
          <Tabs
            tabs={THEMES}
            value={theme}
            onChange={(id) => setTheme(id === 'light' ? 'light' : 'dark')}
            ariaLabel="Theme"
          />
        </header>
        <main id={PANEL_ID} className="canvas-page">
          {page === undefined ? null : <page.Page />}
        </main>
      </div>
    </ThemeProvider>
  );
}
