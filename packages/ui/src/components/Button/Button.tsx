import type { ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  loading = false,
  disabled = false,
  type = 'button',
  children,
  onClick,
  ariaLabel,
}: {
  variant?: ButtonVariant | undefined;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
  type?: 'button' | 'submit' | 'reset' | undefined;
  children?: ReactNode;
  onClick?: (() => void) | undefined;
  ariaLabel?: string | undefined;
}) {
  return (
    <button
      type={type}
      className="anvil-button"
      data-variant={variant}
      data-loading={loading ? true : undefined}
      disabled={disabled || loading}
      aria-busy={loading ? true : undefined}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
