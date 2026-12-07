import type { ReactNode } from 'react';
import { Button, ErrorState, Spinner } from '@anvil/ui';
import type { ExtensionEntry, ExtensionListingState } from './useExtensionListing';

export function ExtensionListingGate({
  state,
  onRetry,
  children,
}: {
  state: ExtensionListingState;
  onRetry: () => void;
  children: (entries: readonly ExtensionEntry[]) => ReactNode;
}) {
  if (state.kind === 'failed') {
    return (
      <div className="extensions-state">
        <ErrorState title="The extension list could not be read" message={state.message} />
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (state.kind === 'loading') {
    return (
      <div className="extensions-state">
        <Spinner label="Loading extensions" />
      </div>
    );
  }
  return children(state.entries);
}
