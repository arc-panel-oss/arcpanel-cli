import { expect, it } from 'vitest';
import { operations } from '@arcpanel/sdk';
import { deriveName, generate } from '../../scripts/manifest.js';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
it('derives plural and singular tag nouns and honors Node.js overrides', () => {
  expect(deriveName('listMailAccounts', 'Mail')).toEqual({
    resource: 'mail',
    action: 'list-accounts',
  });
  expect(deriveName('getWebDomain', 'Web domains')).toEqual({
    resource: 'web-domains',
    action: 'get',
  });
  expect(
    deriveName('getNodejsAppLogs', 'Node.js apps', {
      resource: 'node-apps',
      noun: 'node app',
    }),
  ).toEqual({ resource: 'node-apps', action: 'get-logs' });
});
it('maps each SDK operation exactly once, prevents collisions and rejects stale overrides', () => {
  const overrides = parse(readFileSync('overrides/commands.yaml', 'utf8'));
  const commands = generate(operations, overrides);
  expect(commands).toHaveLength(Object.keys(operations).length);
  expect(
    new Set(
      commands
        .filter((c) => !c.replacement)
        .map((c) => `${c.resource}/${c.action}`),
    ).size,
  ).toBe(commands.filter((c) => !c.replacement).length);
  expect(commands.find((c) => c.operationId === 'getMe')?.replacement).toBe(
    'whoami',
  );
  expect(() =>
    generate(operations, { ...overrides, operations: { doesNotExist: {} } }),
  ).toThrow(/doesNotExist/);
});
it('gives no command a flag that the root program already takes', async () => {
  const manifest = JSON.parse(
    readFileSync('src/generated/commands.json', 'utf8'),
  ) as { operationId: string; flags?: { flag?: string; name: string }[] }[];
  const main = readFileSync('src/main.ts', 'utf8');
  const list = main.slice(
    main.indexOf('for (const option of ['),
    main.indexOf('program.option(option)'),
  );
  const globals = new Set([
    'version',
    'help',
    ...[...list.matchAll(/'--(?:no-)?([a-z-]+)(?: <[^>]+>)?'/g)].map(
      (m) => m[1]!,
    ),
  ]);
  expect(globals).toContain('profile');
  expect(
    manifest.flatMap((c) =>
      (c.flags ?? [])
        .filter((f) => globals.has(f.flag ?? f.name))
        .map((f) => `${c.operationId} --${f.flag ?? f.name}`),
    ),
  ).toEqual([]);
});
it('drops a plural noun ending in -sses from the action (E42 app processes)', () => {
  expect(deriveName('listAppProcesses', 'App processes')).toEqual({
    resource: 'app-processes',
    action: 'list',
  });
  expect(deriveName('createAppProcess', 'App processes')).toEqual({
    resource: 'app-processes',
    action: 'create',
  });
  expect(deriveName('getAppProcessLogs', 'App processes')).toEqual({
    resource: 'app-processes',
    action: 'get-logs',
  });
});
