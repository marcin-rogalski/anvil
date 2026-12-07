import { defineView } from '@anvil/sdk';
import { FlowDesignerView } from './FlowDesignerView';

export const flowDesignerView = defineView({
  id: 'flow.designer.canvas', // matches the manifest contribution — the two halves must agree
  title: 'Flow designer',
  order: 3,
  icon: 'flow',
  region: 'inspector',
  component: FlowDesignerView,
});
