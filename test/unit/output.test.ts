import { expect, it } from 'vitest';
import { format } from '../../src/output/format.js';
it('preserves the API envelope for JSON and applies JMESPath before formatting', () => {
  const body = {
    data: [{ name: 'alice', role: 'admin', password: 'private' }],
    meta: { total: 1 },
  };
  expect(JSON.parse(format(body, 'json'))).toEqual(body);
  expect(format(body, 'text', { columns: ['name', 'role'] })).toBe(
    'alice\tadmin\n',
  );
  expect(format(body, 'table', { columns: ['name', 'role'] })).not.toContain(
    'private',
  );
  expect(format(body, 'json', { query: 'data[].name' })).toBe(
    '[\n  "alice"\n]\n',
  );
  expect(() => format(body, 'table', { columns: ['missing'] })).toThrow(
    /available.*name/i,
  );
  expect(
    format({ data: { name: 'alice', settings: { a: 1 } } }, 'table'),
  ).toContain('{"a":1}');
  expect(
    format({ data: { name: 'alice', token: 'private' } }, 'table', {
      defaultColumns: ['name'],
    }),
  ).not.toContain('private');
});
