import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressBar } from './ProgressBar';
import { Spinner } from './Spinner';

describe('Spinner', () => {
  it('announces itself as a status', () => {
    render(<Spinner />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('carries a custom label', () => {
    render(<Spinner label="Starting run" />);
    expect(screen.getByRole('status', { name: 'Starting run' })).toBeInTheDocument();
  });
});

describe('ProgressBar', () => {
  it('announces its value', () => {
    render(<ProgressBar value={40} label="Upload" />);
    const bar = screen.getByRole('progressbar', { name: 'Upload' });
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
  });

  it('clamps out-of-range values', () => {
    render(<ProgressBar value={140} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });
});
