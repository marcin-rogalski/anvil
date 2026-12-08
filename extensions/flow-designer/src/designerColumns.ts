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
