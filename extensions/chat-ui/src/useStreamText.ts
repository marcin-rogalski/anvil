import { useEffect, useState } from 'react';
import { getIpcClient } from '@anvil/sdk';

/** The text a stream has carried so far, attached while `streamId` is set. */
export function useStreamText(streamId: string | undefined): string | undefined {
  const [received, setReceived] = useState<{ streamId: string; text: string } | undefined>();
  useEffect(() => {
    if (streamId === undefined) return;
    const client = getIpcClient();
    const unsubscribe = client.on('streams.chunk', (chunk) => {
      if (chunk.streamId !== streamId) return;
      const added = chunk.chunks.join('');
      setReceived((current) => ({
        streamId,
        text: (current?.streamId === streamId ? current.text : '') + added,
      }));
    });
    void client.invoke('streams.attach', { streamId });
    return () => {
      unsubscribe();
      void client.invoke('streams.detach', { streamId });
    };
  }, [streamId]);
  if (streamId === undefined) return undefined;
  return received?.streamId === streamId ? received.text : '';
}
