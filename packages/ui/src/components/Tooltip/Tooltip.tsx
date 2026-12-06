import { useId, useState, type ReactNode } from 'react';

export function Tooltip({ content, children }: { content: string; children: ReactNode }) {
  const tooltipId = useId();
  const [shown, setShown] = useState(false);
  return (
    <fieldset
      className="anvil-tooltip"
      aria-describedby={shown ? tooltipId : undefined}
      onMouseEnter={() => setShown(true)}
      onMouseLeave={() => setShown(false)}
      onFocus={() => setShown(true)}
      onBlur={() => setShown(false)}
    >
      {children}
      {shown ? (
        <span role="tooltip" id={tooltipId} className="anvil-tooltip-content">
          {content}
        </span>
      ) : null}
    </fieldset>
  );
}
