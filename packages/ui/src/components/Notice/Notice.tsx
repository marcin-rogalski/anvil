import type { ReactNode } from 'react';
import { Icon, type IconName } from '../Icon/Icon';

export function Notice({
  title,
  body,
  actions,
  icon = 'decision',
}: {
  title: string;
  body: ReactNode;
  actions: ReactNode;
  icon?: IconName | undefined;
}) {
  return (
    <div className="anvil-notice" role="status" aria-live="polite">
      <span className="anvil-notice-icon">
        <Icon name={icon} />
      </span>
      <p className="anvil-notice-title">{title}</p>
      <p className="anvil-notice-body">{body}</p>
      <div className="anvil-notice-actions">{actions}</div>
    </div>
  );
}
