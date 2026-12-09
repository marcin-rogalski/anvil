import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { calculatePanelWidth, FloatingPanel } from './FloatingPanel';

function CollapsibleHarness() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  return (
    <FloatingPanel
      side="end"
      label="Context"
      title="Context"
      collapse={{
        isCollapsed,
        icon: 'inspector',
        collapseLabel: 'Collapse the context panel',
        expandLabel: 'Open the context panel',
        onCollapsedChange: setIsCollapsed,
      }}
    >
      <p>the plan</p>
    </FloatingPanel>
  );
}

describe('FloatingPanel', () => {
  it('draws one panel for either side, named and titled', () => {
    render(
      <>
        <FloatingPanel side="start" label="Sessions" title="Sessions">
          <p>rows</p>
        </FloatingPanel>
        <FloatingPanel side="end" label="Context" title="Context">
          <p>plan</p>
        </FloatingPanel>
      </>,
    );
    expect(screen.getByRole('complementary', { name: 'Sessions' })).toHaveAttribute(
      'data-side',
      'start',
    );
    expect(screen.getByRole('complementary', { name: 'Context' })).toHaveAttribute(
      'data-side',
      'end',
    );
    expect(screen.getByRole('heading', { name: 'Sessions' })).toBeInTheDocument();
  });

  it('collapses to its button in the same corner, and opens again from it', async () => {
    render(<CollapsibleHarness />);
    expect(screen.getByRole('button', { name: 'Collapse the context panel' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Collapse the context panel' }));
    expect(screen.queryByRole('complementary', { name: 'Context' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open the context panel' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByText('the plan')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open the context panel' }));
    expect(screen.getByText('the plan')).toBeInTheDocument();
  });

  it('folds into its corner before it reports the collapse, where motion is allowed', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }) as MediaQueryList);
    try {
      render(<CollapsibleHarness />);
      fireEvent.click(screen.getByRole('button', { name: 'Collapse the context panel' }));
      expect(screen.getByRole('complementary', { name: 'Context' })).toHaveAttribute(
        'data-motion',
        'folding',
      );
      act(() => vi.advanceTimersByTime(400));
      fireEvent.click(screen.getByRole('button', { name: 'Open the context panel' }));
      expect(screen.getByRole('complementary', { name: 'Context' })).toHaveAttribute(
        'data-motion',
        'unfolding',
      );
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('hands focus to the button that replaces the one pressed, both ways', async () => {
    render(<CollapsibleHarness />);
    await userEvent.click(screen.getByRole('button', { name: 'Collapse the context panel' }));
    expect(screen.getByRole('button', { name: 'Open the context panel' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Open the context panel' }));
    expect(screen.getByRole('button', { name: 'Collapse the context panel' })).toHaveFocus();
  });

  it('finishes a fold on time while the caller keeps re-rendering', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }) as MediaQueryList);
    try {
      const { rerender } = render(<CollapsibleHarness />);
      fireEvent.click(screen.getByRole('button', { name: 'Collapse the context panel' }));
      act(() => vi.advanceTimersByTime(300));
      rerender(<CollapsibleHarness />);
      act(() => vi.advanceTimersByTime(150));
      expect(screen.getByRole('button', { name: 'Open the context panel' })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('steps its width from the keyboard on the inner edge', () => {
    const onResize = vi.fn();
    render(
      <FloatingPanel
        side="end"
        label="Designer panel"
        widthPx={280}
        resize={{ label: 'Resize the designer panel', minPx: 240, maxPx: 400, onResize }}
      >
        <p>tools</p>
      </FloatingPanel>,
    );
    fireEvent.keyDown(screen.getByRole('separator', { name: 'Resize the designer panel' }), {
      key: 'ArrowLeft',
    });
    expect(onResize).toHaveBeenCalledWith(296);
  });
});

describe('calculatePanelWidth', () => {
  const limits = { minPx: 240, maxPx: 400 };

  it('grows a start panel to the right and an end panel to the left', () => {
    expect(
      calculatePanelWidth({ startPx: 260, pointerDeltaPx: 40, side: 'start', ...limits }),
    ).toBe(300);
    expect(calculatePanelWidth({ startPx: 260, pointerDeltaPx: -40, side: 'end', ...limits })).toBe(
      300,
    );
  });

  it('holds between the minimum and the maximum', () => {
    expect(
      calculatePanelWidth({ startPx: 260, pointerDeltaPx: -500, side: 'start', ...limits }),
    ).toBe(240);
    expect(
      calculatePanelWidth({ startPx: 260, pointerDeltaPx: 500, side: 'start', ...limits }),
    ).toBe(400);
  });
});
