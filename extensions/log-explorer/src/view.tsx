import { defineView } from '@anvil/sdk';
import { LogExplorerView } from './LogExplorerView';

export const logExplorerView = defineView({
  id: 'log.explorer.facts', // pairs with the manifest contribution of this id
  component: LogExplorerView,
});
