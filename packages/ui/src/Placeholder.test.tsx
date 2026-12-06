import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Placeholder } from './Placeholder';

describe('Placeholder', () => {
  it('renders the scaffold label', () => {
    render(<Placeholder />);
    expect(screen.getByText('Anvil scaffold')).toBeInTheDocument();
  });
});
