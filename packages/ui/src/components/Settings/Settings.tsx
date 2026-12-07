import { type ReactNode, useId } from 'react';
import { Icon } from '../Icon/Icon';

export function SettingsPage({
  title,
  lead,
  back,
  children,
}: {
  title: string;
  lead?: string | undefined;
  back?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="anvil-settings-page">
      {back}
      <h1 className="anvil-settings-page-title">{title}</h1>
      {lead === undefined ? null : <p className="anvil-settings-page-lead">{lead}</p>}
      {children}
    </div>
  );
}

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
  label: ReactNode;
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

export function SettingsBackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="anvil-settings-back" onClick={onClick}>
      <Icon name="back" size={14} />
      {label}
    </button>
  );
}

export function SettingsDangerZone({ children }: { children: ReactNode }) {
  return <div className="anvil-settings-danger-zone">{children}</div>;
}
