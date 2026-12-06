import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorState } from './ErrorState';

describe('ErrorState', () => {
  it('announces the failure and the remediation', () => {
    render(
      <ErrorState
        title="Run failed"
        message="capability timed out"
        hint="Raise the timeout in settings"
      />,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('capability timed out')).toBeInTheDocument();
    expect(screen.getByText('Raise the timeout in settings')).toBeInTheDocument();
  });

  it('renders a bare message', () => {
    render(<ErrorState message="store unreachable" />);
    expect(screen.getByRole('alert')).toHaveTextContent('store unreachable');
  });
});
