import { defineView } from '@anvil/sdk';
import { ApprovalsView } from './ApprovalsView';

export const approvalsView = defineView({
  id: 'anvil.approvals.pending', // pairs with the manifest contribution of this id
  component: ApprovalsView,
});
