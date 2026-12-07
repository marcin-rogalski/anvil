import type { AppPreferenceChangesDto, AppPreferencesDto } from './Ipc';

const THEME_LABELS: Readonly<Record<AppPreferencesDto['theme'], string>> = {
  system: 'Follow system',
  dark: 'Dark',
  light: 'Light',
  'high-contrast': 'High contrast',
};

const EXPIRY_LABELS: Readonly<Record<number, string>> = {
  60: '1 hour',
  1440: '24 hours',
  10080: '7 days',
};

const toOnOff = (isOn: boolean): string => (isOn ? 'On' : 'Off');

function toExpiryText(minutes: number | null): string {
  if (minutes === null) return 'Never';
  return EXPIRY_LABELS[minutes] ?? `${minutes} minutes`;
}

/** Words each changed app preference the way Settings does, in the order Settings lists them. */
export function describeAppPreferenceChanges(
  changes: AppPreferenceChangesDto,
): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (changes.theme !== undefined) {
    lines.push({ label: 'Theme', value: THEME_LABELS[changes.theme] });
  }
  if (changes.keepRunningWithWindowsClosed !== undefined) {
    lines.push({
      label: 'Keep running with every window closed',
      value: toOnOff(changes.keepRunningWithWindowsClosed),
    });
  }
  if (changes.openAtLogin !== undefined) {
    lines.push({ label: 'Open at login', value: toOnOff(changes.openAtLogin) });
  }
  if (changes.startMinimized !== undefined) {
    lines.push({ label: 'Start minimized', value: toOnOff(changes.startMinimized) });
  }
  if (changes.openOnSurfaceId !== undefined) {
    lines.push({ label: 'Open on', value: changes.openOnSurfaceId ?? 'The last surface' });
  }
  if (changes.showApprovalPrompt !== undefined) {
    lines.push({
      label: 'Show a prompt in the window',
      value: toOnOff(changes.showApprovalPrompt),
    });
  }
  if (changes.approvalExpiryMinutes !== undefined) {
    lines.push({
      label: 'Expire a waiting request after',
      value: toExpiryText(changes.approvalExpiryMinutes),
    });
  }
  if (changes.listenerPort !== undefined) {
    lines.push({ label: 'Port', value: String(changes.listenerPort) });
  }
  return lines;
}
