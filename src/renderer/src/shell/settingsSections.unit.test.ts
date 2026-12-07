import { describe, expect, it } from 'vitest';
import {
  findExtensionIdFromRoute,
  findSettingsSectionFromRoute,
  toExtensionSettingsRoute,
  toSettingsRoute,
} from './settingsSections';

describe('findSettingsSectionFromRoute', () => {
  it('reads the section a settings route names', () => {
    expect(findSettingsSectionFromRoute(toSettingsRoute('listener'))?.title).toBe(
      'Listener and MCP',
    );
  });

  it('lands the bare route, and a section that no longer exists, on General', () => {
    expect(findSettingsSectionFromRoute('settings')?.id).toBe('general');
    expect(findSettingsSectionFromRoute('settings/retired')?.id).toBe('general');
  });

  it('answers the Extensions section for an extension route', () => {
    expect(findSettingsSectionFromRoute('settings/extensions/demo.provider')?.id).toBe(
      'extensions',
    );
  });

  it('answers nothing for a route outside settings', () => {
    expect(findSettingsSectionFromRoute('')).toBeUndefined();
    expect(findSettingsSectionFromRoute('gallery')).toBeUndefined();
    expect(findSettingsSectionFromRoute('settingsx/general')).toBeUndefined();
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
