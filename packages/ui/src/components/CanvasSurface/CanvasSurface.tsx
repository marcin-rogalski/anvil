import type { CSSProperties, ReactNode } from 'react';

/** A surface the canvas fills edge to edge, with floating panels over it. The shell draws
    no padding around it and floats its tabs over its top. */
export function CanvasSurface({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
}) {
  return (
    <div
      className={
        className === undefined ? 'anvil-canvas-surface' : `anvil-canvas-surface ${className}`
      }
      style={style}
    >
      {children}
    </div>
  );
}
