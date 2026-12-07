import { describe, expect, it } from 'vitest';
import {
  FIRST_SETTINGS_SECTION,
  findSettingsSectionIdFromRoute,
  toSettingsRoute,
} from './settingsSections';

describe('findSettingsSectionIdFromRoute', () => {
  it('reads the section id a settings route names', () => {
    expect(findSettingsSectionIdFromRoute(toSettingsRoute('listener'))).toBe('listener');
    expect(findSettingsSectionIdFromRoute('settings/extensions/demo.provider')).toBe('extensions');
  });

  it('lands the bare route, the tray route and an empty id on the first app section', () => {
    expect(findSettingsSectionIdFromRoute('settings')).toBe('general');
    expect(findSettingsSectionIdFromRoute('settings/')).toBe('general');
  });

  it('answers nothing for a route outside settings', () => {
    expect(findSettingsSectionIdFromRoute('')).toBeUndefined();
    expect(findSettingsSectionIdFromRoute('gallery')).toBeUndefined();
    expect(findSettingsSectionIdFromRoute('settingsx/general')).toBeUndefined();
  });
});

describe('FIRST_SETTINGS_SECTION', () => {
  it('names the General section the stale-route fallback lands on', () => {
    expect(FIRST_SETTINGS_SECTION.id).toBe('general');
  });
});
