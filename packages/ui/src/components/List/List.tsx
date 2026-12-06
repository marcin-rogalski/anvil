import type { ReactNode } from 'react';

export function List({
  children,
  ariaLabel,
}: {
  children: ReactNode;
  ariaLabel?: string | undefined;
}) {
  return (
    <ul className="anvil-list" aria-label={ariaLabel}>
      {children}
    </ul>
  );
}

export function ListItem({
  children,
  selected = false,
}: {
  children: ReactNode;
  selected?: boolean | undefined;
}) {
  return (
    <li className="anvil-list-item" data-selected={selected ? true : undefined}>
      {children}
    </li>
  );
}
