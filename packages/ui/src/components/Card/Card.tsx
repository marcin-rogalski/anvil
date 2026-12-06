import type { ReactNode } from 'react';

export function Card({
  title,
  actions,
  children,
}: {
  title?: string | undefined;
  actions?: ReactNode | undefined;
  children: ReactNode;
}) {
  return (
    <section className="anvil-card">
      {title === undefined && actions === undefined ? null : (
        <header className="anvil-card-header">
          {title === undefined ? null : <h3 className="anvil-card-title">{title}</h3>}
          {actions === undefined ? null : <div className="anvil-card-actions">{actions}</div>}
        </header>
      )}
      <div className="anvil-card-body">{children}</div>
    </section>
  );
}
