import { useLayoutEffect, type ReactNode } from 'react';

/** The design-system modes: dark is the `:root` default; light and
 * high-contrast override the semantic colour roles. */
export type ThemeName = 'light' | 'dark' | 'high-contrast';

/** Applies a theme by setting `data-theme` on the document element; the
 * semantic token scopes do the rest. */
export function ThemeProvider({ theme, children }: { theme: ThemeName; children: ReactNode }) {
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return <>{children}</>;
}
