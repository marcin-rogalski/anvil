import { useId } from 'react';
import { Field, getDescribedBy } from '../Field/Field';

export type SelectOption = { value: string; label: string };

export function Select({
  label,
  description,
  error,
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  required = false,
  id: providedId,
  ariaLabel,
}: {
  label?: string | undefined;
  description?: string | undefined;
  error?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  options: readonly (SelectOption | string)[];
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  id?: string | undefined;
  ariaLabel?: string | undefined;
}) {
  const generated = useId();
  const id = providedId ?? generated;
  const normalized: SelectOption[] = options.map((option) =>
    typeof option === 'string' ? { value: option, label: option } : option,
  );
  return (
    <Field id={id} label={label} description={description} error={error} required={required}>
      <select
        id={id}
        className="anvil-select"
        value={value}
        disabled={disabled}
        required={required}
        aria-required={required || undefined}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={getDescribedBy(id, description, error)}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
      >
        {placeholder === undefined ? null : (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {normalized.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
