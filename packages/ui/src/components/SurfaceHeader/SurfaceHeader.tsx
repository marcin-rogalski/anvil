import type { ReactNode } from 'react';

export function SurfaceHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode | undefined;
  actions?: ReactNode | undefined;
}) {
  return (
    <header className="anvil-surface-header">
      <h1 className="anvil-surface-title">{title}</h1>
      {subtitle === undefined ? null : <span className="anvil-surface-subtitle">{subtitle}</span>}
      {actions === undefined ? null : <div className="anvil-surface-actions">{actions}</div>}
    </header>
  );
}
