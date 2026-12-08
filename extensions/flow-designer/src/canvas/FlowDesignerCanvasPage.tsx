import '@xyflow/react/dist/style.css';
import '../flowDesigner.css';
import './designPage.css';
import './designNode.css';
import '../designerLayout.css';
import type { GridRow } from './FieldStateGrid';
import { FieldStateGrid } from './FieldStateGrid';
import { FlowDesignerPanel } from './FlowDesignerPanel';
import type { DesignerOverlay } from './FlowDesignerPanel';
import { FRAGMENTS } from './fragments';

const SURFACES: readonly {
  overlay: DesignerOverlay;
  title: string;
  note: string;
  flowId: string;
}[] = [
  {
    overlay: 'details',
    title: 'Flow details',
    note: "A row's pencil. Save writes a revision; a proposed flow's fields are read only.",
    flowId: 'demo.digest',
  },
  {
    overlay: 'trace',
    title: 'Trace',
    note: "The run status' View trace, and Run now once the run ends.",
    flowId: 'demo.digest',
  },
  {
    overlay: 'proposal',
    title: 'Proposal review',
    note: "A proposed flow's notice: what activating it would change, and the two answers.",
    flowId: 'demo.inbox',
  },
];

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

/** The flow designer's page on the design canvas: the surface, what opens over it, and its parts. */
export function FlowDesignerCanvasPage() {
  return (
    <div className="design-page">
      <section className="design-section" aria-label="Main surface">
        <h2 className="design-section-title">Main surface</h2>
        <p className="design-section-lead">
          The canvas is the background. The flows list floats over its left edge and the panel with
          the toolbox and the inspector over its right, each inset from the edges so the canvas
          shows around them as it pans. A click on a row opens that flow; its pencil opens the
          flow's name and description in a modal. The panel's tabs switch the toolbox and the
          inspector; its inner edge resizes it. Drag a menu item onto the canvas to add it; the
          chevron opens a node's fields. Draw a link from an empty dot; pull a linked dot to move
          its links, or drop them on the background to remove them. Hold a linked output still for a
          second to draw one more link from it. Click a link or a node to select it; Delete or
          Backspace removes it. Selecting the start shows its trigger in the inspector.
        </p>
        <div className="design-panel">
          <FlowDesignerPanel />
        </div>
      </section>

      <section className="design-section" aria-label="Surfaces">
        <h2 className="design-section-title">Surfaces</h2>
        <p className="design-section-lead">
          What opens over the designer. The modal covers the window; the drawer floats over the
          canvas' right edge, inset like the panels, with no scrim.
        </p>
        <div className="design-surfaces">
          {SURFACES.map((surface) => (
            <div key={surface.overlay}>
              <h3 className="design-surface-title">{surface.title}</h3>
              <p className="design-section-lead">{surface.note}</p>
              <div className="design-panel">
                <FlowDesignerPanel
                  initialFlowId={surface.flowId}
                  initialOverlay={surface.overlay}
                />
              </div>
            </div>
          ))}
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
          <li>
            Settled: the flows list, the panel and the drawer float 12px in from the canvas' edges,
            framed on every side, so the canvas shows around them as it pans.
          </li>
        </ul>
      </section>
    </div>
  );
}
