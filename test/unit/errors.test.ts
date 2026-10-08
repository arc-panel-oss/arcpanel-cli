import { expect, it } from 'vitest';
import {
  ArcPanelError,
  ArcPanelTaskError,
  ArcPanelTimeoutError,
  ArcPanelConnectionError,
} from '@arcpanel/sdk';
import codes from '../../src/generated/error-codes.json' with { type: 'json' };
import { exitCode, exitCodes } from '../../src/errors/exit-codes.js';
it('assigns a deliberate exit to each SDK error code and distinguishes request and wait timeout', () => {
  expect(Object.keys(exitCodes).sort()).toEqual([...codes].sort());
  for (const code of codes)
    expect(
      exitCode(new ArcPanelError(400, { code: code as any, message: 'test' })),
    ).toBe(exitCodes[code as keyof typeof exitCodes]);
  expect(exitCode(new ArcPanelTimeoutError(1))).toBe(8);
  expect(exitCode(new ArcPanelTimeoutError(1), true)).toBe(9);
  expect(
    exitCode(new ArcPanelTaskError({ id: 'test', status: 'failed' } as any)),
  ).toBe(9);
  expect(
    exitCode(new ArcPanelConnectionError('https://test.invalid', new Error())),
  ).toBe(8);
});
