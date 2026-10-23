import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, it } from 'vitest';

// `arc commands` (E37 §4.3): the public, machine-readable list of commands
// that agents and the skills' checks read. It needs no profile or server.
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'arc-commands-'));
});
function run(
  args: string[],
): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['bin/arc.js', ...args], {
      env: {
        ...process.env,
        ARCPANEL_CONFIG_FILE: join(dir, 'config'),
        ARCPANEL_SHARED_CREDENTIALS_FILE: join(dir, 'credentials'),
      },
      stdio: 'pipe',
    });
    let out = '',
      err = '';
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (err += c));
    child.stdin.end();
    child.on('close', (code) => resolve({ code, out, err }));
  });
}
interface Listed {
  resource: string | null;
  action: string | null;
  operationId: string | null;
  method: string | null;
  path: string | null;
  positionals: string[];
  flags: { name: string; type: string; required: boolean }[];
  dryRun: boolean;
  confirmation: boolean;
  async: boolean;
  kind: string;
}
async function listed(args: string[] = []): Promise<Listed[]> {
  const result = await run(['commands', '--output', 'json', ...args]);
  expect(result.code, result.err).toBe(0);
  return JSON.parse(result.out) as Listed[];
}

it('lists every generated command with its operation, arguments and flags', async () => {
  const commands = await listed();
  const domains = commands.find(
    (c) => c.resource === 'web-domains' && c.action === 'create',
  );
  expect(domains).toMatchObject({
    operationId: 'createWebDomain',
    method: 'POST',
    path: '/users/{user}/web-domains',
    positionals: ['user'],
    dryRun: true,
    confirmation: false,
    async: false,
    kind: 'json',
  });
  expect(domains!.flags).toContainEqual({
    name: 'domain',
    type: 'string',
    required: true,
  });
  expect(
    commands.find((c) => c.resource === 'web-domains' && c.action === 'delete'),
  ).toMatchObject({ confirmation: true, dryRun: true });
  expect(
    commands.find((c) => c.resource === 'backups' && c.action === 'create'),
  ).toMatchObject({ async: true });
  // Operations replaced by a hand-written command are listed under that command only
  expect(
    commands
      .filter((c) => c.operationId === 'startUpload')
      .map((c) => `${c.resource} ${c.action}`),
  ).toEqual(['files upload']);
});

it('lists the hand-written commands and the global flags', async () => {
  const commands = await listed();
  const names = commands.map((c) =>
    [c.resource, c.action].filter(Boolean).join(' '),
  );
  expect(names).toEqual(
    expect.arrayContaining([
      'configure',
      'configure list',
      'whoami',
      'completion',
      'commands',
      'tasks wait',
      'files upload',
    ]),
  );
  expect(commands.find((c) => c.resource === 'whoami')).toMatchObject({
    operationId: 'getMe',
    method: 'GET',
    path: '/me',
  });
  expect(
    commands.find((c) => c.resource === 'files' && c.action === 'upload'),
  ).toMatchObject({ positionals: ['user', 'local-path'] });
  const global = commands.find((c) => c.kind === 'global');
  expect(global).toMatchObject({ resource: null, action: null });
  expect(global!.flags).toContainEqual({
    name: 'no-retry',
    type: 'boolean',
    required: false,
  });
  expect(global!.flags.map((f) => f.name)).toEqual(
    expect.arrayContaining([
      'profile',
      'output',
      'query',
      'dry-run',
      'yes',
      'wait',
      'input-json',
    ]),
  );
});

it('narrows the list to one resource and prints its table columns', async () => {
  const only = await listed(['--resource', 'web-domains']);
  expect(only.length).toBeGreaterThan(5);
  expect(new Set(only.map((c) => c.resource))).toEqual(
    new Set(['web-domains']),
  );
  const table = await run([
    'commands',
    '--resource',
    'tasks',
    '--output',
    'table',
  ]);
  expect(table.code, table.err).toBe(0);
  expect(table.out.split('\n')[0]).toMatch(
    /^resource\s+action\s+dryRun\s+confirmation$/,
  );
  expect(table.out).toMatch(/tasks\s+wait\s+false\s+false/);
});

it('filters the list with --query', async () => {
  const result = await run([
    'commands',
    '--output',
    'json',
    '--query',
    "[?resource=='dns'].action",
  ]);
  expect(result.code, result.err).toBe(0);
  expect(JSON.parse(result.out)).toContain('list-records');
});

it('refuses an unknown resource with a usage error', async () => {
  const result = await run(['commands', '--resource', 'nope']);
  expect(result.code).toBe(2);
  expect(result.err).toMatch(/Unknown resource nope/);
});

it('shows the commands command in the help', async () => {
  const result = await run(['--help']);
  expect(result.out).toMatch(/^\s+commands\b/m);
});

it('lists the commands of panel 2.2: app processes, malware scan and Fleet (E42, E25, E43)', async () => {
  const commands = await listed();
  const names = commands.map((c) => `${c.resource} ${c.action}`);
  expect(names).toEqual(
    expect.arrayContaining([
      'app-processes list',
      'app-processes create',
      'app-processes get',
      'app-processes update',
      'app-processes delete',
      'app-processes get-env',
      'app-processes set-env',
      'app-processes get-logs',
      'app-processes reload',
      'app-processes restart',
      'app-processes start',
      'app-processes stop',
      'app-processes start-task',
      'app-processes get-task',
      'app-processes get-presets',
      'malware get-summary',
      'malware list-findings',
      'malware ignore-finding',
      'malware quarantine-finding',
      'malware list-ignores',
      'malware delete-ignore',
      'malware list-quarantine',
      'malware delete-quarantine',
      'malware restore-quarantine',
      'malware list-scans',
      'malware start-scan',
      'requests get',
      'server get-service-logs',
      'web-domains list-all',
      'databases list-all',
      'cron list-all-jobs',
      'node-apps list-all',
      'backups list-all',
    ]),
  );
  const find = (resource: string, action: string) =>
    commands.find((c) => c.resource === resource && c.action === action)!;
  expect(find('app-processes', 'get-logs')).toMatchObject({
    operationId: 'getAppProcessLogs',
    positionals: ['user', 'domain', 'name'],
  });
  expect(find('web-domains', 'list-all').flags.map((f) => f.name)).toEqual(
    expect.arrayContaining(['user', 'updated-since', 'limit', 'offset']),
  );
  for (const [resource, action] of [
    ['app-processes', 'delete'],
    ['app-processes', 'stop'],
    ['malware', 'quarantine-finding'],
    ['malware', 'restore-quarantine'],
  ])
    expect(find(resource!, action!), `${resource} ${action}`).toMatchObject({
      confirmation: true,
      dryRun: true,
    });
  expect(find('requests', 'get')).toMatchObject({
    path: '/requests/{id}',
    positionals: ['id'],
  });
});
