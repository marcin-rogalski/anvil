import { type ReactNode, useId, useState } from 'react';
import { Icon } from '../Icon/Icon';

/** A list row whose description stays hidden until the title is clicked: title left,
 * meta and actions right, and a chevron that marks the open state. */
export function ExpandableRow({
  title,
  meta,
  actions,
  description,
}: {
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  description: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const descriptionId = useId();
  return (
    <div className="anvil-expandable-row">
      <div className="anvil-expandable-row-header">
        <button
          type="button"
          className="anvil-expandable-row-toggle"
          aria-expanded={expanded}
          aria-controls={descriptionId}
          onClick={() => setExpanded((current) => !current)}
        >
          <Icon name="chevron" size={12} />
          <span className="anvil-expandable-row-title">{title}</span>
        </button>
        <span className="anvil-expandable-row-meta">
          {meta}
          {actions}
        </span>
      </div>
      {expanded ? (
        <p id={descriptionId} className="anvil-expandable-row-description">
          {description}
        </p>
      ) : null}
    </div>
  );
}
