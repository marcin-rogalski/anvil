// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ExpandableRow } from './ExpandableRow';

describe('ExpandableRow', () => {
  it('keeps the description hidden until the title is clicked, and hides it again', async () => {
    render(
      <ExpandableRow
        title="log.explorer"
        description="Version 1.2.0. First party."
        meta={<span>active</span>}
      />,
    );
    const toggle = screen.getByRole('button', { name: /log\.explorer/ });
    expect(screen.queryByText('Version 1.2.0. First party.')).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.getByText('Version 1.2.0. First party.')).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.queryByText('Version 1.2.0. First party.')).not.toBeInTheDocument();
  });

  it('announces the open state and points the toggle at its description', async () => {
    render(<ExpandableRow title="flow.designer" description="Dropped in." meta="1.0.0" />);
    const toggle = screen.getByRole('button', { name: /flow\.designer/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const description = screen.getByText('Dropped in.');
    expect(description).toHaveAttribute('id', toggle.getAttribute('aria-controls') ?? '');
  });

  it('carries meta and actions at the right of the header, outside the toggle', () => {
    render(
      <ExpandableRow
        title="a.active"
        description="Version 1.2.0."
        meta={<span>active</span>}
        actions={
          <button type="button" onClick={() => undefined}>
            Approve
          </button>
        }
      />,
    );
    const meta = document.querySelector('.anvil-expandable-row-meta');
    expect(meta).not.toBeNull();
    expect(within(meta as HTMLElement).getByText('active')).toBeInTheDocument();
    expect(
      within(meta as HTMLElement).getByRole('button', { name: 'Approve' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /a\.active/ })).not.toHaveTextContent('Approve');
  });
});
