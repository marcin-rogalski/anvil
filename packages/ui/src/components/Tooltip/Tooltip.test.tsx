import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Tooltip } from './Tooltip';

describe('Tooltip', () => {
  it('reveals its content on hover and hides again', async () => {
    render(
      <Tooltip content="Full id: 9f2c…">
        <button type="button">9f2c</button>
      </Tooltip>,
    );
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    await userEvent.hover(screen.getByRole('button', { name: '9f2c' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Full id: 9f2c…');
    await userEvent.unhover(screen.getByRole('button', { name: '9f2c' }));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('reveals its content on keyboard focus', async () => {
    render(
      <Tooltip content="Copy path">
        <button type="button">copy</button>
      </Tooltip>,
    );
    await userEvent.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent('Copy path');
  });

  it('opens beside its trigger on the right when asked to', async () => {
    render(
      <Tooltip content="Fetch a page and read it" side="right">
        <button type="button">web.fetch</button>
      </Tooltip>,
    );
    const trigger = screen.getByRole('button', { name: 'web.fetch' });
    const fieldset = trigger.closest('fieldset');
    if (fieldset === null) throw new Error('the tooltip wraps no fieldset');
    fieldset.getBoundingClientRect = () => new DOMRect(10, 40, 200, 30);
    await userEvent.hover(trigger);
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveAttribute('data-side', 'right');
    expect(tooltip).toHaveStyle({ left: '210px', top: '55px' });
  });
});
