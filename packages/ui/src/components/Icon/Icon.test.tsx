import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ICON_NAMES, Icon } from './Icon';

describe('Icon', () => {
  it('draws every named icon as a hidden, sized svg', () => {
    for (const name of ICON_NAMES) {
      const { container, unmount } = render(<Icon name={name} size={12} />);
      const svg = container.querySelector('svg');
      expect(svg).toHaveAttribute('data-icon', name);
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).toHaveAttribute('width', '12');
      expect(svg?.childElementCount).toBeGreaterThan(0);
      unmount();
    }
  });
});
