import { describe, expect, it } from 'vitest';
import { findSurfaceIdFromShortcut, isInspectorShortcut } from './surfaceShortcut';

const surfaces = [{ id: 'chat' }, { id: 'sensor-notes' }];
const command = (key: string) => ({
  key,
  code: `Key${key.toUpperCase()}`,
  metaKey: true,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
});

describe('findSurfaceIdFromShortcut', () => {
  it('maps ⌘ and a digit to the surface at that position', () => {
    expect(findSurfaceIdFromShortcut(command('1'), surfaces)).toBe('chat');
    expect(findSurfaceIdFromShortcut(command('2'), surfaces)).toBe('sensor-notes');
  });

  it('maps the physical digit when the layout types another character on it', () => {
    expect(findSurfaceIdFromShortcut({ ...command('&'), code: 'Digit1' }, surfaces)).toBe('chat');
  });

  it('maps ⌘, to settings', () => {
    expect(findSurfaceIdFromShortcut(command(','), surfaces)).toBe('settings');
  });

  it('ignores a digit past the last surface, zero, and anything beyond nine', () => {
    expect(findSurfaceIdFromShortcut(command('3'), surfaces)).toBeUndefined();
    expect(findSurfaceIdFromShortcut(command('0'), surfaces)).toBeUndefined();
    expect(findSurfaceIdFromShortcut(command('i'), surfaces)).toBeUndefined();
  });

  it('leaves a digit without ⌘, or with another modifier, to the focused control', () => {
    expect(
      findSurfaceIdFromShortcut({ ...command('1'), metaKey: false }, surfaces),
    ).toBeUndefined();
    expect(findSurfaceIdFromShortcut({ ...command('1'), altKey: true }, surfaces)).toBeUndefined();
    expect(
      findSurfaceIdFromShortcut({ ...command('1'), shiftKey: true }, surfaces),
    ).toBeUndefined();
  });
});

describe('isInspectorShortcut', () => {
  it('matches ⌥⌘I by the physical key, whatever character ⌥ produced', () => {
    expect(isInspectorShortcut({ ...command('ˆ'), code: 'KeyI', altKey: true })).toBe(true);
  });

  it('does not match ⌘I or ⌥⌘ with another key', () => {
    expect(isInspectorShortcut({ ...command('i'), code: 'KeyI' })).toBe(false);
    expect(isInspectorShortcut({ ...command('j'), code: 'KeyJ', altKey: true })).toBe(false);
  });
});
