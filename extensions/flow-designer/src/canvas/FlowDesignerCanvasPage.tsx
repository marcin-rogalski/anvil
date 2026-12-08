import '@xyflow/react/dist/style.css';
import '../flowDesigner.css';
import './designPage.css';
import './designNode.css';
import '../designerLayout.css';
import type { GridRow } from './FieldStateGrid';
import { FieldStateGrid } from './FieldStateGrid';
import { FlowDesignerPanel } from './FlowDesignerPanel';
import { FRAGMENTS } from './fragments';

const GRID_ROWS: readonly GridRow[] = [
  ...FRAGMENTS.map((fragment) => ({ kind: 'graph' as const, fragment })),
  {
    kind: 'menu',
    id: 'menu-open',
    title: 'Menu',
    note: 'Every group open. Each item is the node it drops; hover one for its description.',
    collapsed: [],
  },
  {
    kind: 'menu',
    id: 'menu-collapsed',
    title: 'Menu, groups folded',
    note: 'notes and web folded; a folded group keeps its count.',
    collapsed: ['notes', 'web'],
  },
];

/** The flow designer's page on the design canvas: the node and its menu, whole and fragment by fragment. */
export function FlowDesignerCanvasPage() {
  return (
    <div className="design-page">
      <section className="design-section" aria-label="Main surface">
        <h2 className="design-section-title">Main surface</h2>
        <p className="design-section-lead">
          The Flow designer tab fills the shell's content area, with no shell sidebar beside it. The
          editor of one flow. The back arrow leads to the list of every flow, whose details show in
          the same inspector; Edit, on its row or in its details, or a double-click opens it in the
          editor. Drag either column's inner edge to resize it. The inspector opens and closes from
          the header, its title bar or Escape, and only there. Drag a menu item onto the canvas to
          add it; the chevron opens a node's fields. Draw a link from an empty dot; pull a linked
          dot to move its links, or drop them on the background to remove them. Hold a linked output
          still for a second to draw one more link from it. Click a link or a node to select it;
          Delete or Backspace removes it. With the inspector open, selecting the start shows its
          trigger.
        </p>
        <div className="design-panel">
          <FlowDesignerPanel />
        </div>
      </section>

      <section className="design-section" aria-label="Fragments">
        <h2 className="design-section-title">Fragments</h2>
        <p className="design-section-lead">
          One fragment per row; folded on the left, open on the right.
        </p>
        <FieldStateGrid rows={GRID_ROWS} />
      </section>

      <section className="design-section" aria-label="Open decisions">
        <h2 className="design-section-title">Open decisions</h2>
        <ul className="design-decisions">
          <li>
            Does a node remember that its fields are open, in the saved layout, or does every flow
            open folded?
          </li>
          <li>
            Folded, several links between two nodes draw as one line. Should that line carry a
            count, such as ×3?
          </li>
          <li>
            Every step today has an out dot for its whole output, so an end node exists only if a
            step whose output nothing reads drops that dot. Should it?
          </li>
          <li>
            Is a start edge stored in the flow, or drawn to whichever steps have no inputs? The
            engine hands the trigger's payload to every step today.
          </li>
          <li>
            Do the column widths and whether the inspector is open persist across sessions, and for
            every flow alike?
          </li>
          <li>
            The header lost History. Does the revision history move to the flow's properties in the
            inspector, or somewhere else?
          </li>
        </ul>
      </section>
    </div>
  );
}
