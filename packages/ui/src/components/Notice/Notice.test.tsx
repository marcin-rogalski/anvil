import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../Button/Button';
import { Notice } from './Notice';

describe('Notice', () => {
  it('announces politely and holds its actions', () => {
    render(
      <Notice
        title="An agent is waiting for your decision"
        body="claude-code wants to save the flow “Morning digest”."
        actions={<Button variant="primary">Decide</Button>}
      />,
    );
    const notice = screen.getByRole('status');
    expect(notice).toHaveAttribute('aria-live', 'polite');
    expect(notice).toHaveTextContent('An agent is waiting for your decision');
    expect(screen.getByRole('button', { name: 'Decide' })).toBeInTheDocument();
  });
});
