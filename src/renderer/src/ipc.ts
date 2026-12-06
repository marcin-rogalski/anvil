import { ipcChannels, ipcEvents } from '@anvil/sdk';
import type {
  IpcBridge,
  IpcChannelName,
  IpcEventName,
  IpcEventPayload,
  IpcRequest,
  IpcResponse,
} from '@anvil/sdk';
import type { ZodType } from 'zod';

/** The transport the preload exposes: strings in, unvalidated payloads out. */
interface RawBridge {
  invoke(channel: string, request: unknown): Promise<unknown>;
  on(event: string, handler: (payload: unknown) => void): () => void;
}

declare global {
  interface Window {
    anvil: RawBridge;
  }
}

// Main validates requests in and responses out; this client re-validates what crosses
// into the renderer, so a bad response fails here and never inside a view.
export const anvil: IpcBridge = {
  async invoke<C extends IpcChannelName>(
    channel: C,
    request: IpcRequest<C>,
  ): Promise<IpcResponse<C>> {
    const response = await window.anvil.invoke(channel, request);
    const contract: { response: ZodType } = ipcChannels[channel];
    return contract.response.parse(response) as IpcResponse<C>;
  },
  on<E extends IpcEventName>(event: E, handler: (payload: IpcEventPayload<E>) => void): () => void {
    const contract: ZodType = ipcEvents[event];
    return window.anvil.on(event, (payload) => {
      handler(contract.parse(payload) as IpcEventPayload<E>);
    });
  },
};
