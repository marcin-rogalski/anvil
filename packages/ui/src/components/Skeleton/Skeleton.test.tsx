import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Skeleton } from './Skeleton';

describe('Skeleton', () => {
  it('takes the width of the content it stands in for, hidden from assistive tech', () => {
    const { container } = render(<Skeleton width="60%" />);
    const bar = container.querySelector('.anvil-skeleton');
    expect(bar).toHaveStyle({ width: '60%' });
    expect(bar).toHaveAttribute('aria-hidden', 'true');
  });
});
