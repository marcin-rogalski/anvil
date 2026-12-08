import { defineView } from '@anvil/sdk';
import { FlowDesignerView } from './FlowDesignerView';

export const flowDesignerView = defineView({
  id: 'flow.designer.canvas', // pairs with the manifest contribution of this id
  component: FlowDesignerView,
});
