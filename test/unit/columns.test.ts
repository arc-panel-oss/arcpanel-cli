import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { readFileSync } from 'node:fs';
import commands from '../../src/generated/commands.json' with { type: 'json' };
it('records the list operations deliberately using schema-derived columns', () => {
  const overrides = parse(
    readFileSync('overrides/commands.yaml', 'utf8'),
  ).operations;
  expect(
    commands
      .filter(
        (c) =>
          c.operationId.startsWith('list') &&
          !overrides[c.operationId]?.defaultColumns,
      )
      .map((c) => ({ operationId: c.operationId, columns: c.defaultColumns })),
  ).toMatchSnapshot();
});
