import { Button, IconButton } from '@anvil/ui';
import { CONTEXT_LAYERS, CONTEXT_WINDOW_TOKENS } from './chatFixtures';

const noop = (): void => {};

/** The panel slot, filled by the context extension: the plan the model will see. */
export function ContextPanel({ onClose }: { onClose: () => void }) {
  const total = CONTEXT_LAYERS.reduce((sum, layer) => sum + layer.tokens, 0);
  return (
    <aside className="cv-context" aria-label="Context">
      <header className="cv-context-head">
        <h3 className="cv-context-title">Context</h3>
        <IconButton icon="close" label="Close the context panel" onClick={onClose} />
      </header>
      <p className="cv-context-lead">What the model sees this turn, layer by layer.</p>
      <ul className="cv-layers">
        {CONTEXT_LAYERS.map((layer) => (
          <li key={layer.name}>
            <span className="cv-layer-name">{layer.name}</span>
            <span className="cv-layer-track">
              <span
                className="cv-layer-bar"
                style={{ width: `${Math.round((layer.tokens / total) * 100)}%` }}
              />
            </span>
            <span className="cv-layer-tokens">{layer.tokens}</span>
          </li>
        ))}
      </ul>
      <p className="cv-context-total">
        {total} of {CONTEXT_WINDOW_TOKENS} tokens
      </p>
      <Button variant="secondary" size="sm" onClick={noop}>
        Compact now
      </Button>
    </aside>
  );
}
