import { createIpcClient, setIpcClient } from '@anvil/sdk';
import type { RawIpcBridge } from '@anvil/sdk';

declare global {
  interface Window {
    anvil: RawIpcBridge;
  }
}

/** Wires the preload bridge into the sdk client before any view renders. */
export function registerIpcBridge(): void {
  if (window.anvil === undefined) {
    throw new Error('the preload bridge is missing — window.anvil was never exposed');
  }
  setIpcClient(createIpcClient(window.anvil));
}
