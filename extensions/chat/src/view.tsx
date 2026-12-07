import { defineView } from '@anvil/sdk';
import { ChatView } from './ChatView';

export const chatView = defineView({
  id: 'anvil.chat.thread', // matches the manifest contribution — the two halves must agree
  title: 'Chat',
  order: 4,
  menuIcon: '💬',
  component: ChatView,
});
