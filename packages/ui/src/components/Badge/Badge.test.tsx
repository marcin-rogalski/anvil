import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from './Badge';

describe('Badge', () => {
  it('shows a positive count', () => {
    const { container } = render(<Badge count={3} />);
    expect(container.textContent).toBe('3');
  });

  it('renders nothing for zero, so no empty badge ever shows', () => {
    const { container } = render(<Badge count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('caps a large count', () => {
    const { container } = render(<Badge count={250} />);
    expect(container.textContent).toBe('99+');
  });
});
