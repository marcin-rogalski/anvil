import { Fragment as ReactFragment } from 'react';
import { groupCapabilities } from '../flowEditing';
import { CAPABILITY_ENTRIES } from './canvasFixtures';
import { DesignFrame } from './DesignFrame';
import { DesignPalette } from './DesignPalette';
import type { Fragment } from './fragments';

export type GridRow =
  | { readonly kind: 'graph'; readonly fragment: Fragment }
  | {
      readonly kind: 'menu';
      readonly id: string;
      readonly title: string;
      readonly note: string;
      readonly collapsed: readonly string[];
    };

const FIELD_STATES = [
  {
    id: 'folded',
    name: 'Fields folded',
    rule: 'The default, on the canvas and in the menu. Each side keeps one point; every link meets there, a pill when it stands for several fields.',
    isExpanded: false,
  },
  {
    id: 'open',
    name: 'Fields open',
    rule: "The chevron opens a node's fields: one named row and one dot per field.",
    isExpanded: true,
  },
] as const;

const PALETTE_GROUPS = groupCapabilities(CAPABILITY_ENTRIES);

export function FieldStateGrid({ rows }: { rows: readonly GridRow[] }) {
  return (
    <div className="design-grid-scroll">
      <div
        className="design-grid"
        style={{ gridTemplateColumns: `160px repeat(${FIELD_STATES.length}, 340px)` }}
      >
        <div className="design-grid-corner" />
        {FIELD_STATES.map((state) => (
          <div key={state.id} className="design-grid-state">
            <span className="design-grid-state-name">{state.name}</span>
            <span className="design-grid-state-rule">{state.rule}</span>
          </div>
        ))}
        {rows.map((row) => {
          const head = row.kind === 'graph' ? row.fragment : row;
          return (
            <ReactFragment key={head.id}>
              <div className="design-grid-fragment">
                <h3 className="design-grid-fragment-title">{head.title}</h3>
                <p className="design-grid-fragment-note">{head.note}</p>
              </div>
              {FIELD_STATES.map((state) => (
                <div
                  key={state.id}
                  className={row.kind === 'menu' ? 'design-grid-cell is-menu' : 'design-grid-cell'}
                >
                  {row.kind === 'graph' ? (
                    <DesignFrame
                      fragment={row.fragment}
                      isExpanded={state.isExpanded}
                      isInteractive={false}
                    />
                  ) : (
                    <DesignPalette
                      groups={PALETTE_GROUPS}
                      isExpanded={state.isExpanded}
                      initiallyCollapsed={row.collapsed}
                    />
                  )}
                </div>
              ))}
            </ReactFragment>
          );
        })}
      </div>
    </div>
  );
}
