import { type ReactNode, useId } from 'react';
import { Icon, type IconName } from '../Icon/Icon';

export function SidebarSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode | undefined;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section className="anvil-sidebar-section" aria-labelledby={headingId}>
      <h2 className="anvil-sidebar-heading">
        <span id={headingId}>{title}</span>
        {action}
      </h2>
      <ul className="anvil-sidebar-list">{children}</ul>
    </section>
  );
}

export function SidebarDivider() {
  return <li className="anvil-sidebar-divider" aria-hidden="true" />;
}

export function SidebarItem({
  label,
  meta,
  icon,
  current = false,
  onSelect,
}: {
  label: string;
  meta?: string | undefined;
  icon?: IconName | undefined;
  current?: boolean | undefined;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className="anvil-sidebar-item"
        aria-current={current ? 'true' : undefined}
        title={label}
        onClick={onSelect}
      >
        {icon === undefined ? null : <Icon name={icon} />}
        <span className="anvil-sidebar-item-label">{label}</span>
        {meta === undefined ? null : <span className="anvil-sidebar-item-meta">{meta}</span>}
      </button>
    </li>
  );
}
