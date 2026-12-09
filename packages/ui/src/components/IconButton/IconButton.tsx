import { Badge } from '../Badge/Badge';
import { Icon, type IconName } from '../Icon/Icon';

export function IconButton({
  icon,
  label,
  shortcut,
  pressed,
  expanded,
  badge = 0,
  disabled = false,
  onClick,
}: {
  icon: IconName;
  label: string;
  shortcut?: string | undefined;
  pressed?: boolean | undefined;
  expanded?: boolean | undefined;
  badge?: number | undefined;
  disabled?: boolean | undefined;
  onClick?: (() => void) | undefined;
}) {
  return (
    <button
      type="button"
      className="anvil-icon-button"
      aria-label={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      title={shortcut === undefined ? label : `${label} (${shortcut})`}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
      <Badge count={badge} />
    </button>
  );
}
