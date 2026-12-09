import { Button, FloatingPanel } from '@anvil/ui';
import type { ShowContextInput } from './ChatUiPort';

// chat.css colours five layers; a sixth reuses the first colour.
const LAYER_COLOURS = 5;

/** Tokens used, as a whole percent of the model's window. */
export function calculateContextPercent(context: ShowContextInput): number {
  const used = context.layers.reduce((sum, layer) => sum + layer.tokens, 0);
  return Math.round((used / context.windowTokens) * 100);
}

/** The floating context panel: the plan the model will see, layer by layer. Collapsed, it is
    one button in the same corner. */
export function ContextPanel({
  context,
  isCollapsed,
  onCollapsedChange,
  onCompact,
}: {
  context: ShowContextInput | undefined;
  isCollapsed: boolean;
  onCollapsedChange: (isCollapsed: boolean) => void;
  onCompact: () => void;
}) {
  return (
    <FloatingPanel
      side="end"
      label="Context"
      title="Context"
      height="content"
      collapse={{
        isCollapsed,
        icon: 'inspector',
        collapseLabel: 'Collapse the context panel',
        expandLabel: 'Open the context panel',
        onCollapsedChange,
      }}
    >
      <div className="cv-context">
        {context === undefined ? (
          <p className="cv-context-empty">Nothing measured yet</p>
        ) : (
          <ContextPlan context={context} onCompact={onCompact} />
        )}
      </div>
    </FloatingPanel>
  );
}

function ContextPlan({ context, onCompact }: { context: ShowContextInput; onCompact: () => void }) {
  const used = context.layers.reduce((sum, layer) => sum + layer.tokens, 0);
  return (
    <>
      <p className="cv-context-total">
        <span className="cv-context-percent">{calculateContextPercent(context)}%</span>
        <span>
          {used.toLocaleString('en-GB')} of {context.windowTokens.toLocaleString('en-GB')} tokens
        </span>
      </p>
      <div className="cv-context-strip" aria-hidden="true">
        {context.layers.map((layer, index) => (
          <span
            key={layer.name}
            className="cv-context-segment"
            data-layer={index % LAYER_COLOURS}
            style={{ width: `${(layer.tokens / context.windowTokens) * 100}%` }}
          />
        ))}
      </div>
      <ul className="cv-layers">
        {context.layers.map((layer, index) => (
          <li key={layer.name}>
            <span
              className="cv-layer-swatch"
              data-layer={index % LAYER_COLOURS}
              aria-hidden="true"
            />
            <span className="cv-layer-name">{layer.name}</span>
            <span className="cv-layer-tokens">{layer.tokens}</span>
          </li>
        ))}
      </ul>
      <Button variant="secondary" size="sm" onClick={onCompact}>
        Compact now
      </Button>
    </>
  );
}
