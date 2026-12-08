export interface DesignerColumns {
  readonly toolboxWidthPx: number;
  readonly inspectorWidthPx: number;
  readonly isInspectorOpen: boolean;
}

export const INITIAL_COLUMNS: DesignerColumns = {
  toolboxWidthPx: 240,
  inspectorWidthPx: 280,
  isInspectorOpen: true,
};

// The narrowest toolbox still fits a menu card at its canvas width, with its dots.
export const TOOLBOX_WIDTH = { minPx: 240, maxPx: 400 };
