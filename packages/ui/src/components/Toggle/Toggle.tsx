import { useId } from 'react';
import { Field, getDescribedBy } from '../Field/Field';

export function Toggle({
  label,
  ariaLabel,
  description,
  error,
  checked,
  onChange,
  disabled = false,
  id: providedId,
}: {
  label?: string | undefined;
  ariaLabel?: string | undefined;
  description?: string | undefined;
  error?: string | undefined;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean | undefined;
  id?: string | undefined;
}) {
  const generated = useId();
  const id = providedId ?? generated;
  return (
    <Field id={id} label={label} description={description} error={error}>
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        className="anvil-toggle"
        disabled={disabled}
        aria-describedby={getDescribedBy(id, description, error)}
        onClick={() => onChange(!checked)}
      />
    </Field>
  );
}
