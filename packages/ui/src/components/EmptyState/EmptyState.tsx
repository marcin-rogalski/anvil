import type { ReactNode } from 'react';

export function EmptyState({
  title,
  hint,
  icon,
}: {
  title: string;
  hint?: string | undefined;
  icon?: ReactNode | undefined;
}) {
  return (
    <div role="status" className="anvil-empty">
      {icon === undefined ? null : (
        <div className="anvil-empty-icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <p className="anvil-empty-title">{title}</p>
      {hint === undefined ? null : <p className="anvil-empty-hint">{hint}</p>}
    </div>
  );
}
