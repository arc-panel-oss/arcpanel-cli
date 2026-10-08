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
it('prints log lines as they are in text and table output (E37 §4.3)', () => {
  const body = {
    data: { lines: ['[error] one\twith a tab', 'two \u001b[31mred\u001b[0m'] },
    meta: { type: 'error', lines: 200 },
  };
  expect(format(body, 'text', { lines: 'lines' })).toBe(
    '[error] one\twith a tab\ntwo [31mred[0m\n',
  );
  expect(format(body, 'table', { lines: 'lines' })).toBe(
    format(body, 'text', { lines: 'lines' }),
  );
  expect(format({ data: { lines: [] } }, 'text', { lines: 'lines' })).toBe('');
  expect(JSON.parse(format(body, 'json', { lines: 'lines' }))).toEqual(body);
  expect(format(body, 'text', { lines: 'lines', query: 'meta.type' })).toBe(
    'error\n',
  );
});
