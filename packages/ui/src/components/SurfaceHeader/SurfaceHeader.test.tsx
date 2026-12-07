import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../Button/Button';
import { SurfaceHeader } from './SurfaceHeader';

describe('SurfaceHeader', () => {
  it('titles the surface and holds its actions', () => {
    render(
      <SurfaceHeader
        title="Sensor notes"
        subtitle="Posted to /hooks/sensor-note"
        actions={<Button>Send a test note</Button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Sensor notes' })).toBeInTheDocument();
    expect(screen.getByText('Posted to /hooks/sensor-note')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send a test note' })).toBeInTheDocument();
  });
});
