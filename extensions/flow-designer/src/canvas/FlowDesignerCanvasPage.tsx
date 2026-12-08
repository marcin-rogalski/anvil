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
          The list of every flow sits in the shell's left menu; its pencil opens the flow's name and
          description in a modal. The canvas is the background: a click on a row opens that flow on
          it. The floating panel on the right carries the toolbox and the inspector, one tab each;
          its inner edge resizes it. Drag a menu item onto the canvas to add it; the chevron opens a
          node's fields. Draw a link from an empty dot; pull a linked dot to move its links, or drop
          them on the background to remove them. Hold a linked output still for a second to draw one
          more link from it. Click a link or a node to select it; Delete or Backspace removes it.
          Selecting the start shows its trigger in the inspector. A run's trace and a proposed
          revision's review open as the shell's drawer floating over the canvas' right edge.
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
            Settled: the start edge is derived, not stored; it links to every step with no inputs.
          </li>
          <li>
            Settled: the panel's width and open state persist across restarts, one setting for the
            view (ADR-0015).
          </li>
          <li>Settled: revision history is hidden for now; it returns in a later epic.</li>
          <li>
            Settled: the proposed-revision review and the run's trace open as the shell's drawer
            floating over the canvas' right edge — no backdrop, the canvas stays the background; the
            strip's buttons open them and Escape closes.
          </li>
        </ul>
      </section>
    </div>
  );
}
