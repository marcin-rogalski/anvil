import { defineView } from '@anvil/sdk';
import { ChatView } from './ChatView';

export const chatView = defineView({
  id: 'anvil.chat.thread', // pairs with the manifest contribution of this id
  component: ChatView,
});
