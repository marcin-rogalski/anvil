import { useEffect, useState } from 'react';
import { getIpcClient } from '@anvil/sdk';
import type { ApprovalDto } from '@anvil/sdk';

export function usePendingApprovals(): readonly ApprovalDto[] {
  const [approvals, setApprovals] = useState<readonly ApprovalDto[]>([]);

  useEffect(() => {
    let live = true;
    const client = getIpcClient();
    const load = (): void => {
      client
        .invoke('approvals.list', {})
        .then((response) => {
          if (live) setApprovals(response.approvals.filter((a) => a.status === 'pending'));
        })
        // The prompt is advisory: the inspector's approvals view reports a failed listing.
        .catch(() => {});
    };
    load();
    const unsubscribe = client.on('facts.appended', ({ fact }) => {
      if (fact.type.startsWith('approval.')) load();
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  return approvals;
}
