import type { ReactNode } from 'react';
import { Icon, type IconName } from '../Icon/Icon';

export type StatusTone = 'neutral' | 'accent' | 'success' | 'danger' | 'attention';

export function StatusChip({
  tone = 'neutral',
  icon,
  children,
}: {
  tone?: StatusTone | undefined;
  icon?: IconName | undefined;
  children: ReactNode;
}) {
  return (
    <span className="anvil-status-chip" data-tone={tone}>
      {icon === undefined ? (
        <span className="anvil-status-dot" aria-hidden="true" />
      ) : (
        <Icon name={icon} size={12} />
      )}
      {children}
    </span>
  );
}
