import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { useSchemaForm } from './useSchemaForm';

const schema = z.object({
  port: z.number().min(1).optional(),
  name: z.string().default('anvil'),
});

describe('useSchemaForm', () => {
  it('starts from the initial values and is not dirty', () => {
    const { result } = renderHook(() =>
      useSchemaForm({ schema, initialValues: { port: 8080, name: 'x' } }),
    );
    expect(result.current.values).toEqual({ port: 8080, name: 'x' });
    expect(result.current.isDirty).toBe(false);
  });

  it('derives defaults when no initial values are given', () => {
    const { result } = renderHook(() => useSchemaForm({ schema }));
    expect(result.current.values).toEqual({ name: 'anvil' });
  });

  it('re-validates on change and shows the error for the changed field', () => {
    const { result } = renderHook(() =>
      useSchemaForm({ schema, initialValues: { port: 8080, name: 'x' } }),
    );
    act(() => result.current.setValue('port', 0));
    expect(result.current.errors.port).toBeDefined();
    act(() => result.current.setValue('port', 9090));
    expect(result.current.errors.port).toBeUndefined();
  });

  it('tracks dirtiness from the initial values', () => {
    const { result } = renderHook(() =>
      useSchemaForm({ schema, initialValues: { port: 8080, name: 'x' } }),
    );
    act(() => result.current.setValue('name', 'y'));
    expect(result.current.isDirty).toBe(true);
  });

  it('refuses to submit invalid values and reports why', () => {
    const onSubmit = vi.fn();
    const { result } = renderHook(() =>
      useSchemaForm({ schema, initialValues: { port: 0, name: 'x' }, onSubmit }),
    );
    act(() => result.current.submit());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(result.current.errors.port).toBeDefined();
  });

  it('submits parsed values when valid', () => {
    const onSubmit = vi.fn();
    const { result } = renderHook(() =>
      useSchemaForm({ schema, initialValues: { port: 8080, name: 'x' }, onSubmit }),
    );
    act(() => result.current.submit());
    expect(onSubmit).toHaveBeenCalledWith({ port: 8080, name: 'x' });
  });

  it('cancels back to the initial values', () => {
    const onCancel = vi.fn();
    const { result } = renderHook(() =>
      useSchemaForm({ schema, initialValues: { port: 8080, name: 'x' }, onCancel }),
    );
    act(() => result.current.setValue('port', 1));
    act(() => result.current.cancel());
    expect(result.current.values).toEqual({ port: 8080, name: 'x' });
    expect(result.current.isDirty).toBe(false);
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
