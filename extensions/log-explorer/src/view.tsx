import { defineView } from '@anvil/sdk';
import { LogExplorerView } from './LogExplorerView';

export const logExplorerView = defineView({
  id: 'log.explorer.facts',
  title: 'Log explorer',
  order: 1,
  icon: 'log',
  region: 'inspector',
  component: LogExplorerView,
});
