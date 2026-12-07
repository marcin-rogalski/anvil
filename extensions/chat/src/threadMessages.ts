import { z } from '@anvil/sdk';
import type { FactDto } from '@anvil/sdk';

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly time: string;
  readonly modelRef: string | undefined;
}

export const CHAT_MESSAGE_TYPES = ['chat.prompt', 'reply.completed'];

const promptPayload = z.object({ text: z.string(), threadId: z.string() });
const replyPayload = z.object({
  text: z.string(),
  threadId: z.string(),
  modelRef: z.string().optional(),
});

// The list is a projection of the log: a prompt is a user message and a completed reply
// an assistant one; every other fact in the thread is context, not a message.
export function toMessages(facts: readonly FactDto[], threadId: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const fact of facts) {
    if (fact.type === 'chat.prompt') {
      const parsed = promptPayload.safeParse(fact.payload);
      if (parsed.success && parsed.data.threadId === threadId) {
        messages.push({
          id: fact.id,
          role: 'user',
          text: parsed.data.text,
          time: fact.time,
          modelRef: undefined,
        });
      }
    } else if (fact.type === 'reply.completed') {
      const parsed = replyPayload.safeParse(fact.payload);
      if (parsed.success && parsed.data.threadId === threadId) {
        messages.push({
          id: fact.id,
          role: 'assistant',
          text: parsed.data.text,
          time: fact.time,
          modelRef: parsed.data.modelRef,
        });
      }
    }
  }
  return messages;
}
