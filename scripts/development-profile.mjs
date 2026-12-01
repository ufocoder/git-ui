import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { homedir } from 'node:os';

export const developmentIdentifier = 'com.ufocoder.git-ui.dev';
export function usesDevelopmentProfile(args) {
  return args[0] === 'dev' && !args.some(arg => ['--help', '-h'].includes(arg));
}
export function developmentProfilePath(platform = process.platform, environment = process.env, home = homedir()) {
  const base = platform === 'win32' ? environment.APPDATA
    : platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : environment.XDG_DATA_HOME || path.join(home, '.local', 'share');
  if (!base) throw new Error('APPDATA is required for the Windows development profile.');
  return path.join(base, developmentIdentifier);
}
export async function prepareDevelopmentProfile(directory = developmentProfilePath()) {
  await mkdir(directory, { recursive: true });
  // Never copy the production profile or personal Git configuration.
  return { GIT_CONFIG_GLOBAL: path.join(directory, 'gitconfig') };
}
export function developmentArguments(args) {
  const forwarded = args.filter(arg => arg !== '--live');
  if (!usesDevelopmentProfile(args)) return forwarded;
  // Applied after user configs so dev cannot accidentally share the release identifier.
  const separator = forwarded.indexOf('--');
  const offset = separator < 0 ? forwarded.length : separator;
  return [...forwarded.slice(0, offset), '--config', JSON.stringify({ identifier: developmentIdentifier }), ...forwarded.slice(offset)];
}
