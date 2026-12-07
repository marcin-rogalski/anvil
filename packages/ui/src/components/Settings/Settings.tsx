import { type ReactNode, useId } from 'react';

export function SettingsGroup({
  title,
  children,
}: {
  title?: string | undefined;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      className="anvil-settings-group"
      aria-labelledby={title === undefined ? undefined : titleId}
    >
      {title === undefined ? null : (
        <h2 id={titleId} className="anvil-settings-group-title">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

export function SettingsRow({
  label,
  help,
  control,
}: {
  label: string;
  help?: string | undefined;
  control: ReactNode;
}) {
  return (
    <div className="anvil-settings-row">
      <span className="anvil-settings-row-label">{label}</span>
      {help === undefined ? null : <p className="anvil-settings-row-help">{help}</p>}
      <div className="anvil-settings-row-control">{control}</div>
    </div>
  );
}
