import { type ReactNode, useId } from 'react';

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

/** A list under a small heading, as a day groups the sessions under it. */
export function ListGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="anvil-list-group" aria-label={label}>
      <h4 className="anvil-list-heading">{label}</h4>
      <List>{children}</List>
    </section>
  );
}

/** One row of any list: a title, an optional meta line, a leading and a trailing mark, and
    actions that show on hover, focus or selection. With `onSelect` the row is a button. */
export function ListItem({
  title,
  meta,
  leading,
  trailing,
  actions,
  isSelected = false,
  isEmphasised = false,
  onSelect,
}: {
  title: ReactNode;
  meta?: ReactNode | undefined;
  leading?: ReactNode | undefined;
  trailing?: ReactNode | undefined;
  actions?: ReactNode | undefined;
  isSelected?: boolean | undefined;
  isEmphasised?: boolean | undefined;
  onSelect?: (() => void) | undefined;
}) {
  const titleId = useId();
  const metaId = useId();
  const trailingId = useId();
  const content = (
    <>
      {leading === undefined ? null : <span className="anvil-list-item-leading">{leading}</span>}
      <span className="anvil-list-item-text">
        <span id={titleId} className="anvil-list-item-title">
          {title}
        </span>
        {meta === undefined ? null : (
          <span id={metaId} className="anvil-list-item-meta">
            {meta}
          </span>
        )}
      </span>
      {trailing === undefined ? null : (
        <span id={trailingId} className="anvil-list-item-trailing">
          {trailing}
        </span>
      )}
    </>
  );
  return (
    <li
      className="anvil-list-item"
      data-selected={isSelected ? true : undefined}
      data-emphasised={isEmphasised ? true : undefined}
    >
      {onSelect === undefined ? (
        <div className="anvil-list-item-main">{content}</div>
      ) : (
        <button
          type="button"
          className="anvil-list-item-main"
          aria-labelledby={trailing === undefined ? titleId : `${titleId} ${trailingId}`}
          aria-describedby={meta === undefined ? undefined : metaId}
          aria-current={isSelected ? 'true' : undefined}
          onClick={onSelect}
        >
          {content}
        </button>
      )}
      {actions === undefined ? null : <span className="anvil-list-item-actions">{actions}</span>}
    </li>
  );
}
