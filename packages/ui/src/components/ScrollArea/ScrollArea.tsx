import type { ReactNode, Ref } from 'react';

/** The one scroll body: every scrolling region of a surface, panel or sheet draws through it,
    so its scrollbar and gutter look the same everywhere. `logLabel` makes it a named log. */
export function ScrollArea({
  children,
  logLabel,
  className,
  ref,
}: {
  children: ReactNode;
  logLabel?: string | undefined;
  className?: string | undefined;
  ref?: Ref<HTMLDivElement> | undefined;
}) {
  const classes = className === undefined ? 'anvil-scroll' : `anvil-scroll ${className}`;
  return logLabel === undefined ? (
    <div ref={ref} className={classes}>
      {children}
    </div>
  ) : (
    <div ref={ref} className={classes} role="log" aria-label={logLabel}>
      {children}
    </div>
  );
}
