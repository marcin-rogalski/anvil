import { describe, expect, it } from 'vitest';
import {
  FIRST_SETTINGS_SECTION,
  findExtensionIdFromRoute,
  findSettingsSectionIdFromRoute,
  toExtensionSettingsRoute,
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

describe('findExtensionIdFromRoute', () => {
  it('reads the extension id the route names', () => {
    expect(findExtensionIdFromRoute('settings/extensions/demo.provider')).toBe('demo.provider');
  });

  it('decodes the id, so what toExtensionSettingsRoute writes comes back', () => {
    expect(findExtensionIdFromRoute(toExtensionSettingsRoute('weird id/ü'))).toBe('weird id/ü');
  });

  it('answers nothing for the list, another section, a malformed id or a longer route', () => {
    expect(findExtensionIdFromRoute('settings/extensions')).toBeUndefined();
    expect(findExtensionIdFromRoute('settings/extensions/')).toBeUndefined();
    expect(findExtensionIdFromRoute('settings/listener/demo.provider')).toBeUndefined();
    expect(findExtensionIdFromRoute('settings/extensions/%E0%A4%A')).toBeUndefined();
    expect(findExtensionIdFromRoute('settings/extensions/a/b')).toBeUndefined();
    expect(findExtensionIdFromRoute('gallery/extensions/demo.provider')).toBeUndefined();
  });
});
