import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../Button/Button';
import { SettingsGroup, SettingsPage, SettingsRow } from './Settings';

describe('SettingsGroup and SettingsRow', () => {
  it('names the group by its title and lays out label, help and control', () => {
    render(
      <SettingsGroup title="Local model">
        <SettingsRow
          label="Endpoint"
          help="Where the OpenAI-compatible server listens."
          control={<Button>Test connection</Button>}
        />
      </SettingsGroup>,
    );
    expect(screen.getByRole('region', { name: 'Local model' })).toBeInTheDocument();
    expect(screen.getByText('Endpoint')).toBeInTheDocument();
    expect(screen.getByText('Where the OpenAI-compatible server listens.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeInTheDocument();
  });

  it('renders an untitled group without a heading', () => {
    render(
      <SettingsGroup>
        <SettingsRow label="Version" control="0.1.0" />
      </SettingsGroup>,
    );
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('SettingsPage', () => {
  it('heads the page with its title and lead', () => {
    render(
      <SettingsPage title="General" lead="How Anvil starts.">
        <SettingsGroup>
          <SettingsRow label="Open at login" control="off" />
        </SettingsGroup>
      </SettingsPage>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'General' })).toBeInTheDocument();
    expect(screen.getByText('How Anvil starts.')).toBeInTheDocument();
    expect(screen.getByText('Open at login')).toBeInTheDocument();
  });
});
