import type { ReactNode } from 'react';

/** The ids a control wires to its description and error paragraphs. */
export function getFieldIds(id: string) {
  return { descriptionId: `${id}-description`, errorId: `${id}-error` };
}

/** The aria-describedby value for a control: the error while one shows, the
 * description otherwise, nothing when neither is present. */
export function getDescribedBy(
  id: string,
  description: string | undefined,
  error: string | undefined,
): string | undefined {
  const { descriptionId, errorId } = getFieldIds(id);
  if (error !== undefined) return errorId;
  if (description !== undefined) return descriptionId;
  return undefined;
}

/** The label, description and error frame every form control shares: the
 * label points at the control, the error replaces the description and is
 * announced, and `data-invalid` lets the binding tint the control. */
export function Field({
  id,
  label,
  description,
  error,
  required = false,
  children,
}: {
  id: string;
  label?: string | undefined;
  description?: string | undefined;
  error?: string | undefined;
  required?: boolean | undefined;
  children: ReactNode;
}) {
  const { descriptionId, errorId } = getFieldIds(id);
  return (
    <div className="anvil-field" data-invalid={error === undefined ? undefined : true}>
      {label === undefined ? null : (
        <label className="anvil-field-label" htmlFor={id}>
          {label}
          {required ? (
            <span className="anvil-field-required" aria-hidden="true">
              {' '}
              *
            </span>
          ) : null}
        </label>
      )}
      {children}
      {description !== undefined && error === undefined ? (
        <p className="anvil-field-description" id={descriptionId}>
          {description}
        </p>
      ) : null}
      {error === undefined ? null : (
        <p className="anvil-field-error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
