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
