import { defineView } from '@anvil/sdk';
import { ApprovalsView } from './ApprovalsView';

export const approvalsView = defineView({
  id: 'anvil.approvals.pending', // matches the manifest contribution — the two halves must agree
  title: 'Approvals',
  order: 2,
  icon: 'shield',
  region: 'inspector',
  component: ApprovalsView,
});
