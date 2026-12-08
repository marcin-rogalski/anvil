import { useId } from 'react';
import { Field, getDescribedBy } from '../Field/Field';

export function Textarea({
  label,
  description,
  error,
  value,
  onChange,
  rows = 3,
  placeholder,
  disabled = false,
  required = false,
  onCommit,
  id: providedId,
}: {
  label?: string | undefined;
  description?: string | undefined;
  error?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  rows?: number | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  /** Fires when the user leaves the field: the moment to save, not each keystroke. */
  onCommit?: (() => void) | undefined;
  id?: string | undefined;
}) {
  const generated = useId();
  const id = providedId ?? generated;
  return (
    <Field id={id} label={label} description={description} error={error} required={required}>
      <textarea
        id={id}
        className="anvil-textarea"
        value={value}
        rows={rows}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-required={required || undefined}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={getDescribedBy(id, description, error)}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onCommit}
      />
    </Field>
  );
}
