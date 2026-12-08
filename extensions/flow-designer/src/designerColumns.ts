export interface DesignerColumns {
  readonly panelWidthPx: number;
  readonly isPanelOpen: boolean;
}

export const INITIAL_COLUMNS: DesignerColumns = {
  panelWidthPx: 280,
  isPanelOpen: true,
};

// The narrowest panel still fits a field row and its label, with the tabs above.
export const PANEL_WIDTH = { minPx: 240, maxPx: 400 };

// The fit keeps the graph clear of the floating flow list: 288 = its 12px inset, its 260px
// width and a 16px gap.
export const CANVAS_FIT_PADDING = { left: 288, right: 16, top: 16, bottom: 16 };
