import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from './ThemeProvider';

describe('ThemeProvider', () => {
  it('applies the theme to the document element', () => {
    render(
      <ThemeProvider theme="light">
        <span>content</span>
      </ThemeProvider>,
    );
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('updates the attribute when the theme changes', () => {
    const { rerender } = render(
      <ThemeProvider theme="dark">
        <span>content</span>
      </ThemeProvider>,
    );
    expect(document.documentElement.dataset.theme).toBe('dark');
    rerender(
      <ThemeProvider theme="high-contrast">
        <span>content</span>
      </ThemeProvider>,
    );
    expect(document.documentElement.dataset.theme).toBe('high-contrast');
  });

  it('renders its children', () => {
    render(
      <ThemeProvider theme="dark">
        <span>anvil</span>
      </ThemeProvider>,
    );
    expect(document.body.textContent).toContain('anvil');
  });
});
