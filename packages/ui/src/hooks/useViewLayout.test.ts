import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useViewLayout } from './useViewLayout';

const DEFAULTS = { toolboxWidthPx: 240, inspectorWidthPx: 280, isInspectorOpen: true };
const KEY = 'anvil.layout.demo.view';

describe('useViewLayout', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to the defaults when nothing is stored', () => {
    const { result } = renderHook(() => useViewLayout('demo.view', DEFAULTS));
    expect(result.current[0]).toEqual(DEFAULTS);
    expect(globalThis.localStorage.getItem(KEY)).toBeNull();
  });

  it('writes a change under the view key and reads it back in a new instance', () => {
    const { result } = renderHook(() => useViewLayout('demo.view', DEFAULTS));
    act(() => result.current[1]({ inspectorWidthPx: 320, isInspectorOpen: false }));
    expect(result.current[0]).toEqual({
      ...DEFAULTS,
      inspectorWidthPx: 320,
      isInspectorOpen: false,
    });
    expect(JSON.parse(globalThis.localStorage.getItem(KEY) ?? '{}')).toEqual({
      toolboxWidthPx: 240,
      inspectorWidthPx: 320,
      isInspectorOpen: false,
    });
    const reopened = renderHook(() => useViewLayout('demo.view', DEFAULTS));
    expect(reopened.result.current[0]).toEqual(result.current[0]);
  });

  it('keeps the defaults for a field the stored value misses or malforms', () => {
    globalThis.localStorage.setItem(
      KEY,
      JSON.stringify({ toolboxWidthPx: 'wide', isInspectorOpen: true, extra: 1 }),
    );
    const { result } = renderHook(() => useViewLayout('demo.view', DEFAULTS));
    expect(result.current[0]).toEqual({ ...DEFAULTS, isInspectorOpen: true });
  });

  it('survives malformed json and a blocked store', () => {
    globalThis.localStorage.setItem(KEY, '{not json');
    const broken = renderHook(() => useViewLayout('demo.view', DEFAULTS));
    expect(broken.result.current[0]).toEqual(DEFAULTS);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    const blocked = renderHook(() => useViewLayout('demo.view', DEFAULTS));
    expect(blocked.result.current[0]).toEqual(DEFAULTS);
    act(() => blocked.result.current[1]({ inspectorWidthPx: 400 }));
    expect(blocked.result.current[0]).toEqual({ ...DEFAULTS, inspectorWidthPx: 400 });
  });
});
