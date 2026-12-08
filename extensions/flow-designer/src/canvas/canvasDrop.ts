import { createContext } from 'react';
import type { XYPosition } from '@xyflow/react';

interface CanvasDropTarget {
  readonly element: HTMLElement;
  addCapabilityAt(capabilityId: string, screenPoint: XYPosition): void;
}

/** Where a menu item dropped by pointer lands: the one canvas registered in the panel. */
export class CanvasDropZone {
  private target: CanvasDropTarget | undefined;

  registerTarget(target: CanvasDropTarget): () => void {
    this.target = target;
    return () => {
      if (this.target === target) this.target = undefined;
    };
  }

  dropCapabilityAt(capabilityId: string, pointer: XYPosition, cardOrigin: XYPosition): boolean {
    const target = this.target;
    const hit = document.elementFromPoint(pointer.x, pointer.y);
    if (target === undefined || hit === null || !target.element.contains(hit)) return false;
    target.addCapabilityAt(capabilityId, cardOrigin);
    return true;
  }
}

export const CanvasDropContext = createContext<CanvasDropZone | undefined>(undefined);
