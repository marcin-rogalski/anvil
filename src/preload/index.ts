import { contextBridge, ipcRenderer } from 'electron';

// A transport and nothing more: channel names arrive as strings from the renderer
// client, which owns the contracts; validation lives at the two ends, not here.
contextBridge.exposeInMainWorld('anvil', {
  invoke: (channel: string, request: unknown): Promise<unknown> =>
    ipcRenderer.invoke(channel, request),
  on: (event: string, handler: (payload: unknown) => void): (() => void) => {
    const listener = (_event: unknown, envelope: unknown): void => {
      if (
        typeof envelope === 'object' &&
        envelope !== null &&
        'event' in envelope &&
        'payload' in envelope &&
        (envelope as { event: unknown }).event === event
      ) {
        handler((envelope as { payload: unknown }).payload);
      }
    };
    ipcRenderer.on('anvil:event', listener);
    return () => {
      ipcRenderer.removeListener('anvil:event', listener);
    };
  },
});
