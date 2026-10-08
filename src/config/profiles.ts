import { readFile, writeFile, mkdir, chmod, rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseIni, stringifyIni, type Ini } from './ini.js';
import { checkPermissions } from './permissions.js';
import { UsageError } from '../errors/exit-codes.js';
export type Env = Record<string, string | undefined>;
export interface Profile {
  name?: string;
  endpoint?: string;
  accessKeyId?: string;
  secretKey?: string;
  caBundle?: string;
  output?: string;
  insecure?: boolean;
}
export function paths(env: Env = process.env) {
  return {
    config: env.ARCPANEL_CONFIG_FILE ?? join(homedir(), '.arcpanel/config'),
    credentials:
      env.ARCPANEL_SHARED_CREDENTIALS_FILE ??
      join(homedir(), '.arcpanel/credentials'),
  };
}
async function read(path: string): Promise<Ini> {
  try {
    return parseIni(await readFile(path, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT')
      return Object.create(null);
    throw e;
  }
}
export function validateProfile(name: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(name))
    throw new UsageError(
      'Profile name must contain only letters, numbers, underscores and hyphens',
    );
}
function configSection(name: string) {
  return name === 'default' ? name : `profile ${name}`;
}
export async function resolveProfile(
  flags: Record<string, any>,
  env: Env = process.env,
): Promise<Profile> {
  const name = flags.profile ?? env.ARCPANEL_PROFILE ?? 'default';
  validateProfile(name);
  const files = paths(env);
  const [configs, credentials] = await Promise.all([
    read(files.config),
    read(files.credentials),
  ]);
  await checkPermissions(files.credentials);
  const cfg = configs[configSection(name)] ?? {};
  if ('insecure' in cfg || 'insecure_skip_tls_verify' in cfg)
    throw new UsageError(
      'A profile cannot store insecure; remove it and use --insecure per call',
    );
  const key = credentials[name] ?? {};
  return {
    name,
    endpoint: flags.endpoint ?? env.ARCPANEL_ENDPOINT ?? cfg.endpoint,
    accessKeyId:
      flags.accessKeyId ?? env.ARCPANEL_ACCESS_KEY_ID ?? key.access_key_id,
    secretKey: env.ARCPANEL_SECRET_KEY ?? key.secret_key,
    caBundle: flags.caBundle ?? env.ARCPANEL_CA_BUNDLE ?? cfg.ca_bundle,
    output: flags.output ?? env.ARCPANEL_OUTPUT ?? cfg.output,
    insecure: flags.insecure ?? env.ARCPANEL_INSECURE === '1',
  };
}
async function atomicWrite(path: string, text: string) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, text, { mode: 0o600 });
  await rename(temp, path);
  if (process.platform !== 'win32') await chmod(path, 0o600);
}
export async function saveProfile(
  name: string,
  profile: Profile,
  env: Env = process.env,
) {
  validateProfile(name);
  const files = paths(env);
  const [configs, keys] = await Promise.all([
    read(files.config),
    read(files.credentials),
  ]);
  const config: Record<string, string> = {};
  if (profile.endpoint) config.endpoint = profile.endpoint;
  if (profile.caBundle) config.ca_bundle = profile.caBundle;
  if (profile.output) config.output = profile.output;
  configs[configSection(name)] = config;
  keys[name] = {
    access_key_id: profile.accessKeyId ?? '',
    secret_key: profile.secretKey ?? '',
  };
  const configText = stringifyIni(configs),
    keyText = stringifyIni(keys);
  await atomicWrite(files.credentials, keyText);
  await atomicWrite(files.config, configText);
}
export async function listProfiles(env: Env = process.env) {
  const files = paths(env);
  const [configs, keys] = await Promise.all([
    read(files.config),
    read(files.credentials),
  ]);
  return [
    ...new Set([
      ...Object.keys(configs).map((n) => n.replace(/^profile /, '')),
      ...Object.keys(keys),
    ]),
  ].map((name) => ({
    name,
    endpoint: configs[configSection(name)]?.endpoint ?? null,
    ca_bundle: configs[configSection(name)]?.ca_bundle ?? null,
    output: configs[configSection(name)]?.output ?? null,
    credentials: Boolean(keys[name]?.access_key_id && keys[name]?.secret_key),
  }));
}
