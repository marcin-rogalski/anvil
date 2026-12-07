// Windows reports no launch reason, so the login entry it registers carries this argument.
export const OPENED_AT_LOGIN_ARG = '--opened-at-login';

export interface LaunchContext {
  readonly platform: NodeJS.Platform;
  readonly loginItemSettings: { readonly wasOpenedAtLogin: boolean };
  readonly argv: readonly string[];
}

export function isOpenedAtLogin(launch: LaunchContext): boolean {
  if (launch.platform === 'darwin') return launch.loginItemSettings.wasOpenedAtLogin;
  if (launch.platform === 'win32') return launch.argv.includes(OPENED_AT_LOGIN_ARG);
  return false;
}
