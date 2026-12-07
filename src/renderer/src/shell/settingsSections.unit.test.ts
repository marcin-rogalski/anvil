import { describe, expect, it } from 'vitest';
import { findSettingsSectionFromRoute, toSettingsRoute } from './settingsSections';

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

  it('answers nothing for a route outside settings', () => {
    expect(findSettingsSectionFromRoute('')).toBeUndefined();
    expect(findSettingsSectionFromRoute('gallery')).toBeUndefined();
    expect(findSettingsSectionFromRoute('settingsx/general')).toBeUndefined();
  });
});
