import { Button, IconButton } from '@anvil/ui';
import {
  CONTEXT_LAYERS,
  CONTEXT_PERCENT,
  CONTEXT_TOKENS,
  CONTEXT_WINDOW_TOKENS,
} from './chatFixtures';

const noop = (): void => {};

/** The panel slot, filled by the context extension: the plan the model will see. */
export function ContextPanel({ onClose }: { onClose: () => void }) {
  return (
    <aside className="cv-context" aria-label="Context">
      <div className="cv-panel-head">
        <h3 className="cv-panel-label">Context</h3>
        <IconButton icon="close" label="Close the context panel" onClick={onClose} />
      </div>
      <p className="cv-context-total">
        <span className="cv-context-percent">{CONTEXT_PERCENT}%</span>
        <span>
          {CONTEXT_TOKENS.toLocaleString('en-GB')} of{' '}
          {CONTEXT_WINDOW_TOKENS.toLocaleString('en-GB')} tokens
        </span>
      </p>
      <div className="cv-context-strip" aria-hidden="true">
        {CONTEXT_LAYERS.map((layer, index) => (
          <span
            key={layer.name}
            className="cv-context-segment"
            data-layer={index}
            style={{ width: `${(layer.tokens / CONTEXT_WINDOW_TOKENS) * 100}%` }}
          />
        ))}
      </div>
      <ul className="cv-layers">
        {CONTEXT_LAYERS.map((layer, index) => (
          <li key={layer.name}>
            <span className="cv-layer-swatch" data-layer={index} aria-hidden="true" />
            <span className="cv-layer-name">{layer.name}</span>
            <span className="cv-layer-tokens">{layer.tokens}</span>
          </li>
        ))}
      </ul>
      <Button variant="secondary" size="sm" onClick={noop}>
        Compact now
      </Button>
    </aside>
  );
}
