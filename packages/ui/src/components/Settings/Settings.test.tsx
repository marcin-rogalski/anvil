import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../Button/Button';
import {
  SettingsBackButton,
  SettingsDangerZone,
  SettingsGroup,
  SettingsPage,
  SettingsRow,
} from './Settings';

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

describe('SettingsBackButton', () => {
  it('names the page it returns to and reports the click', () => {
    const onClick = vi.fn();
    render(<SettingsBackButton label="Extensions" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Extensions' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('sits above the title of a page that takes it', () => {
    render(
      <SettingsPage
        title="demo.extension"
        back={<SettingsBackButton label="Back" onClick={vi.fn()} />}
      >
        <p>body</p>
      </SettingsPage>,
    );
    const back = screen.getByRole('button', { name: 'Back' });
    const title = screen.getByRole('heading', { level: 1, name: 'demo.extension' });
    expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('SettingsDangerZone', () => {
  it('holds its rows and their controls', () => {
    render(
      <SettingsDangerZone>
        <SettingsRow
          label="Revoke approval"
          control={<Button variant="danger">Revoke it</Button>}
        />
      </SettingsDangerZone>,
    );
    expect(screen.getByText('Revoke approval')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revoke it' })).toBeInTheDocument();
  });
});
