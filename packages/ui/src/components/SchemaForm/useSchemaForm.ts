import { useRef, useState } from 'react';
import type { ZodType, ZodError } from 'zod';

export type SchemaFormErrors = Record<string, string>;

const equals = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length && keys.every((key) => equals(left[key], right[key]))
  );
};

const collectIssues = (error: ZodError): SchemaFormErrors => {
  const out: SchemaFormErrors = {};
  for (const issue of error.issues) {
    const path = issue.path.join('.');
    out[path] ??= issue.message;
  }
  return out;
};

const validate = <T>(schema: ZodType<T>, values: unknown): SchemaFormErrors => {
  const parsed = schema.safeParse(values);
  return parsed.success ? {} : collectIssues(parsed.error);
};

const deriveDefaults = <T extends Record<string, unknown>>(schema: ZodType<T>): T => {
  const parsed = schema.safeParse({});
  return parsed.success ? parsed.data : ({} as T);
};

const setIn = (container: unknown, segments: readonly string[], value: unknown): unknown => {
  const [head, ...rest] = segments;
  if (head === undefined) return value;
  if (Array.isArray(container)) {
    const index = Number.parseInt(head, 10);
    const copy = [...container];
    copy[index] = rest.length === 0 ? value : setIn(container[index], rest, value);
    return copy;
  }
  const base =
    typeof container === 'object' && container !== null
      ? (container as Record<string, unknown>)
      : {};
  return {
    ...base,
    [head]: rest.length === 0 ? value : setIn(base[head], rest, value),
  };
};

/** Reads a value at a dotted path (`server.host`, `tags.0`), undefined when any step is missing. */
export const getIn = (container: unknown, path: string): unknown => {
  let current: unknown = container;
  for (const segment of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
};

/** The form state behind `SchemaForm`: controlled values, dirty tracking,
 * re-validation on every change, and submit/cancel. The only `use`-prefixed
 * export of the package. */
export function useSchemaForm<T extends Record<string, unknown>>({
  schema,
  initialValues,
  onSubmit,
  onCancel,
}: {
  schema: ZodType<T>;
  initialValues?: T | undefined;
  onSubmit?: ((values: T) => void) | undefined;
  onCancel?: (() => void) | undefined;
}) {
  const initialRef = useRef<T | null>(null);
  if (initialRef.current === null) {
    initialRef.current = initialValues ?? deriveDefaults(schema);
  }
  const [values, setValues] = useState<T>(initialRef.current);
  const [errors, setErrors] = useState<SchemaFormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);

  const setValue = (path: string, value: unknown) => {
    const next = setIn(values, path.split('.'), value) as T;
    setValues(next);
    setErrors(validate(schema, next));
    setTouched((prev) => ({ ...prev, [path]: true }));
  };

  const submit = () => {
    setSubmitted(true);
    const parsed = schema.safeParse(values);
    if (parsed.success) {
      setErrors({});
      onSubmit?.(parsed.data);
      return;
    }
    setErrors(collectIssues(parsed.error));
  };

  const cancel = () => {
    const initial = initialRef.current;
    if (initial === null) return;
    setValues(initial);
    setErrors({});
    setTouched({});
    setSubmitted(false);
    onCancel?.();
  };

  const shown = submitted
    ? errors
    : Object.fromEntries(Object.entries(errors).filter(([path]) => touched[path]));

  return {
    values,
    errors: shown,
    isDirty: !equals(values, initialRef.current),
    setValue,
    submit,
    cancel,
  };
}
