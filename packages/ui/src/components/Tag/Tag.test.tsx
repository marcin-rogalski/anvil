import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tag } from './Tag';

describe('Tag', () => {
  it('renders its children', () => {
    render(<Tag>Running</Tag>);
    expect(screen.getByText('Running')).toBeInTheDocument();
  });

  it('defaults to the neutral tone', () => {
    render(<Tag>Running</Tag>);
    expect(screen.getByText('Running')).toHaveAttribute('data-tone', 'neutral');
  });

  it('carries the tone for status use', () => {
    render(<Tag tone="danger">Failed</Tag>);
    expect(screen.getByText('Failed')).toHaveAttribute('data-tone', 'danger');
  });
});
