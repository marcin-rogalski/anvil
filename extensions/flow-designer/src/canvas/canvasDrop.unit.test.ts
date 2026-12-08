// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { CanvasDropZone } from './canvasDrop';

const ORIGINAL_ELEMENT_FROM_POINT = document.elementFromPoint;

const stubElementFromPoint = (hit: Element | null): void => {
  document.elementFromPoint = vi.fn(() => hit);
};

describe('CanvasDropZone', () => {
  it('drops onto the registered canvas and hands over the card origin', () => {
    const zone = new CanvasDropZone();
    const element = document.createElement('div');
    const hit = document.createElement('span');
    element.append(hit);
    const addCapabilityAt = vi.fn();
    zone.registerTarget({ element, addCapabilityAt });
    stubElementFromPoint(hit);
    try {
      expect(zone.dropCapabilityAt('demo.echo', { x: 10, y: 20 }, { x: 100, y: 200 })).toBe(true);
    } finally {
      document.elementFromPoint = ORIGINAL_ELEMENT_FROM_POINT;
    }
    expect(addCapabilityAt).toHaveBeenCalledWith('demo.echo', { x: 100, y: 200 });
  });

  it('refuses a drop that lands outside the canvas', () => {
    const zone = new CanvasDropZone();
    const element = document.createElement('div');
    const outside = document.createElement('span');
    const addCapabilityAt = vi.fn();
    zone.registerTarget({ element, addCapabilityAt });
    stubElementFromPoint(outside);
    try {
      expect(zone.dropCapabilityAt('demo.echo', { x: 10, y: 20 }, { x: 100, y: 200 })).toBe(false);
    } finally {
      document.elementFromPoint = ORIGINAL_ELEMENT_FROM_POINT;
    }
    expect(addCapabilityAt).not.toHaveBeenCalled();
  });

  it('refuses a drop with no element under the pointer', () => {
    const zone = new CanvasDropZone();
    const addCapabilityAt = vi.fn();
    zone.registerTarget({ element: document.createElement('div'), addCapabilityAt });
    stubElementFromPoint(null);
    try {
      expect(zone.dropCapabilityAt('demo.echo', { x: 10, y: 20 }, { x: 0, y: 0 })).toBe(false);
    } finally {
      document.elementFromPoint = ORIGINAL_ELEMENT_FROM_POINT;
    }
    expect(addCapabilityAt).not.toHaveBeenCalled();
  });

  it('refuses a drop while no canvas is registered', () => {
    const zone = new CanvasDropZone();
    stubElementFromPoint(document.createElement('span'));
    try {
      expect(zone.dropCapabilityAt('demo.echo', { x: 10, y: 20 }, { x: 0, y: 0 })).toBe(false);
    } finally {
      document.elementFromPoint = ORIGINAL_ELEMENT_FROM_POINT;
    }
  });

  it('keeps the newer target when an older registration unregisters itself', () => {
    const zone = new CanvasDropZone();
    const olderElement = document.createElement('div');
    const olderHit = document.createElement('span');
    olderElement.append(olderHit);
    const newerElement = document.createElement('div');
    const newerHit = document.createElement('span');
    newerElement.append(newerHit);
    const older = vi.fn();
    const newer = vi.fn();
    const unregisterOlder = zone.registerTarget({ element: olderElement, addCapabilityAt: older });
    const unregisterNewer = zone.registerTarget({ element: newerElement, addCapabilityAt: newer });
    unregisterOlder();
    stubElementFromPoint(newerHit);
    try {
      expect(zone.dropCapabilityAt('demo.echo', { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(true);
    } finally {
      document.elementFromPoint = ORIGINAL_ELEMENT_FROM_POINT;
    }
    expect(newer).toHaveBeenCalledWith('demo.echo', { x: 0, y: 0 });
    expect(older).not.toHaveBeenCalled();
    unregisterNewer();
    stubElementFromPoint(newerHit);
    try {
      expect(zone.dropCapabilityAt('demo.echo', { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(false);
    } finally {
      document.elementFromPoint = ORIGINAL_ELEMENT_FROM_POINT;
    }
  });
});
