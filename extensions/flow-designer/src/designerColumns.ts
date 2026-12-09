import type { ArrangeDirection } from './canvasLayout';

export interface DesignerColumns {
  readonly panelWidthPx: number;
  readonly isPanelOpen: boolean;
  readonly arrangeDirection: ArrangeDirection;
}

export const INITIAL_COLUMNS: DesignerColumns = {
  panelWidthPx: 280,
  isPanelOpen: true,
  arrangeDirection: 'right',
};

// The narrowest panel still fits a field row and its label, with the tabs above.
export const PANEL_WIDTH = { minPx: 240, maxPx: 400 };

// The fit keeps the graph clear of the floating flow list: 292 = its 12px inset, its 264px
// width (--anvil-panel-width) and a 16px gap.
export const CANVAS_FIT_PADDING = { left: 292, right: 16, top: 16, bottom: 16 };

// Collapsed, the panel is one button: the control, the padding around it and its border.
const COLLAPSED_PANEL_WIDTH =
  'calc(var(--anvil-control-height) + var(--anvil-space-2) + var(--anvil-border-width) * 2)';

export function calculatePanelClearance(columns: DesignerColumns): string {
  return columns.isPanelOpen ? `${columns.panelWidthPx}px` : COLLAPSED_PANEL_WIDTH;
}
