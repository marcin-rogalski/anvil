import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Button, ErrorState } from '@anvil/ui';

interface ViewErrorBoundaryProps {
  readonly viewId: string;
  readonly children: ReactNode;
}

interface ViewErrorBoundaryState {
  error: Error | undefined;
}

// A view that throws takes its own error state with it; the shell menu keeps working.
export class ViewErrorBoundary extends Component<ViewErrorBoundaryProps, ViewErrorBoundaryState> {
  state: ViewErrorBoundaryState = { error: undefined };

  static getDerivedStateFromError(error: Error): ViewErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`shell: view "${this.props.viewId}" failed:`, error, info);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (error === undefined) {
      return this.props.children;
    }
    return (
      <div className="shell-view-error">
        <ErrorState title="This view stopped working" message={error.message} />
        <Button variant="secondary" onClick={() => this.setState({ error: undefined })}>
          Try again
        </Button>
      </div>
    );
  }
}
