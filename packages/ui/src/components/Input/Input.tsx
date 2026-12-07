import { useId } from 'react';
import { Field, getDescribedBy } from '../Field/Field';

export type InputType =
  | 'text'
  | 'password'
  | 'url'
  | 'date'
  | 'datetime-local'
  | 'email'
  | 'search';

export function Input({
  label,
  description,
  error,
  value,
  onChange,
  type = 'text',
  placeholder,
  disabled = false,
  readOnly = false,
  required = false,
  inputMode,
  onCommit,
  id: providedId,
  ariaLabel,
}: {
  label?: string | undefined;
  description?: string | undefined;
  error?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  type?: InputType | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  required?: boolean | undefined;
  inputMode?: 'text' | 'numeric' | undefined;
  /** Fires when the user leaves the field or presses Enter: the moment to save, not each keystroke. */
  onCommit?: (() => void) | undefined;
  id?: string | undefined;
  ariaLabel?: string | undefined;
}) {
  const generated = useId();
  const id = providedId ?? generated;
  return (
    <Field id={id} label={label} description={description} error={error} required={required}>
      <input
        id={id}
        className="anvil-input"
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        inputMode={inputMode}
        required={required}
        aria-required={required || undefined}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={getDescribedBy(id, description, error)}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onCommit}
        onKeyDown={
          onCommit === undefined
            ? undefined
            : (event) => {
                if (event.key === 'Enter') onCommit();
              }
        }
      />
    </Field>
  );
}
