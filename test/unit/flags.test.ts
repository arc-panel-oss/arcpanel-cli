import { expect, it } from 'vitest';
import { flagsToRequest } from '../../src/runtime/flags-to-request.js';
const command = {
  positionals: [{ name: 'user', type: 'string', required: true }],
  flags: [
    {
      name: 'aliases',
      flag: 'aliases',
      type: 'string',
      array: true,
      target: 'body',
    },
    { name: 'enabled', flag: 'enabled', type: 'boolean', target: 'body' },
    { name: 'limit', flag: 'limit', type: 'number', target: 'query' },
    {
      name: 'mode',
      flag: 'mode',
      type: 'string',
      enum: ['a', 'b'],
      target: 'body',
    },
  ],
  bodyRequired: true,
} as any;
it('merges explicit flags over JSON, preserves booleans, arrays and positional values', async () => {
  expect(
    await flagsToRequest(command, ['alice'], {
      inputJson: '{"enabled":true,"aliases":["old"]}',
      enabled: false,
      aliases: ['one', 'two'],
      limit: '5',
      mode: 'b',
    }),
  ).toEqual({
    user: 'alice',
    limit: 5,
    body: { enabled: false, aliases: ['one', 'two'], mode: 'b' },
  });
  await expect(
    flagsToRequest(command, ['alice'], { mode: 'wrong' }),
  ).rejects.toThrow(/mode/);
  await expect(
    flagsToRequest(command, ['alice'], { limit: 'NaN' }),
  ).rejects.toThrow(/limit/);
  await expect(
    flagsToRequest(command, ['alice'], { inputJson: '[]' }),
  ).rejects.toThrow(/object/);
});
