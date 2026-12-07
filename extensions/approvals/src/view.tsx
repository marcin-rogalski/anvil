import { defineView } from '@anvil/sdk';
import { ApprovalsView } from './ApprovalsView';
import { ApprovalsSettingsView } from './ApprovalsSettingsView';

export const approvalsView = defineView({
  id: 'anvil.approvals.pending', // pairs with the manifest contribution of this id
  component: ApprovalsView,
  settings: {
    id: 'anvil.approvals.settings', // pairs with the manifest settings contribution
    component: ApprovalsSettingsView,
  },
});
