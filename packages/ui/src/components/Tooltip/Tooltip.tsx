import { type FocusEvent, type MouseEvent, type ReactNode, useId, useState } from 'react';

type TooltipSide = 'top' | 'right';

export function Tooltip({
  content,
  side = 'top',
  children,
}: {
  content: string;
  side?: TooltipSide | undefined;
  children: ReactNode;
}) {
  const tooltipId = useId();
  const [anchor, setAnchor] = useState<DOMRect | undefined>(undefined);
  const show = (event: MouseEvent<HTMLFieldSetElement> | FocusEvent<HTMLFieldSetElement>) =>
    setAnchor(event.currentTarget.getBoundingClientRect());
  const hide = () => setAnchor(undefined);
  // A right-side tooltip is fixed to its trigger's edge, so a scrolling column cannot clip it.
  const placement =
    side === 'right' && anchor !== undefined
      ? { left: anchor.right, top: anchor.top + anchor.height / 2 }
      : undefined;
  return (
    <fieldset
      className="anvil-tooltip"
      aria-describedby={anchor === undefined ? undefined : tooltipId}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {anchor === undefined ? null : (
        <span
          role="tooltip"
          id={tooltipId}
          className="anvil-tooltip-content"
          data-side={side}
          style={placement}
        >
          {content}
        </span>
      )}
    </fieldset>
  );
}
