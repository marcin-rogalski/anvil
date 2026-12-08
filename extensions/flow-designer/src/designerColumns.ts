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
