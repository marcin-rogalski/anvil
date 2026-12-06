import { useId } from 'react';
import { Field, getDescribedBy } from '../Field/Field';

export function NumberField({
  label,
  description,
  error,
  value,
  onChange,
  min,
  max,
  step,
  placeholder,
  disabled = false,
  required = false,
  id: providedId,
}: {
  label?: string | undefined;
  description?: string | undefined;
  error?: string | undefined;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  id?: string | undefined;
}) {
  const generated = useId();
  const id = providedId ?? generated;
  return (
    <Field id={id} label={label} description={description} error={error} required={required}>
      <input
        id={id}
        className="anvil-input"
        type="number"
        value={value === undefined || !Number.isFinite(value) ? '' : String(value)}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-required={required || undefined}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={getDescribedBy(id, description, error)}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === '') {
            onChange(undefined);
            return;
          }
          const parsed = event.currentTarget.valueAsNumber;
          onChange(Number.isNaN(parsed) ? undefined : parsed);
        }}
      />
    </Field>
  );
}
