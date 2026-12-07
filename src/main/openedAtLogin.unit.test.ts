import { describe, expect, it } from 'vitest';
import { OPENED_AT_LOGIN_ARG, isOpenedAtLogin } from './openedAtLogin';

const launch = (platform: NodeJS.Platform, wasOpenedAtLogin: boolean, argv: readonly string[]) => ({
  platform,
  loginItemSettings: { wasOpenedAtLogin },
  argv,
});

describe('isOpenedAtLogin', () => {
  it('reads the operating system on macOS and ignores the argument', () => {
    expect(isOpenedAtLogin(launch('darwin', true, ['anvil']))).toBe(true);
    expect(isOpenedAtLogin(launch('darwin', false, ['anvil', OPENED_AT_LOGIN_ARG]))).toBe(false);
  });

  it('reads the login entry argument on Windows and ignores the settings', () => {
    expect(isOpenedAtLogin(launch('win32', false, ['anvil.exe', OPENED_AT_LOGIN_ARG]))).toBe(true);
    expect(isOpenedAtLogin(launch('win32', true, ['anvil.exe']))).toBe(false);
  });

  it('is false where login items do not exist', () => {
    expect(isOpenedAtLogin(launch('linux', true, [OPENED_AT_LOGIN_ARG]))).toBe(false);
  });
});
