import jmespath from 'jmespath';
import { stringify } from 'yaml';
import { UsageError } from '../errors/exit-codes.js';
export interface FormatOptions {
  query?: string;
  columns?: string[];
  defaultColumns?: string[];
  /** Field of `data` that holds log lines, printed one per line in table and text output. */
  lines?: string;
}
// Log lines are server data: keep tabs, drop other control characters so
// that escape sequences cannot drive the terminal.
function printable(line: string): string {
  let text = '';
  for (const char of line) {
    const code = char.charCodeAt(0);
    if (code === 9 || (code > 31 && code !== 127)) text += char;
  }
  return text;
}
function cell(value: unknown): string {
  return value === undefined || value === null
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value).replace(/[\r\n\t]/g, ' ');
}
export function format(
  body: any,
  kind: string,
  options: FormatOptions = {},
): string {
  let value = body;
  if (options.query) {
    try {
      value = jmespath.search(body, options.query);
    } catch {
      throw new UsageError('Invalid JMESPath expression');
    }
  }
  if (kind === 'json') return JSON.stringify(value ?? null, null, 2) + '\n';
  if (kind === 'yaml') return stringify(value ?? null);
  if (!['table', 'text'].includes(kind))
    throw new UsageError('Output must be table, json, yaml or text');
  if (options.lines && !options.query) {
    const lines = value?.data?.[options.lines];
    if (Array.isArray(lines))
      return lines.map((line) => printable(String(line)) + '\n').join('');
  }
  const data = options.query ? value : (value?.data ?? value);
  if (data === null || data === undefined) return '\n';
  if (!Array.isArray(data)) {
    if (typeof data !== 'object') return cell(data) + '\n';
    const fields =
      options.columns ??
      (!options.query && options.defaultColumns?.length
        ? options.defaultColumns
        : Object.keys(data));
    validateColumns(fields, Object.keys(data));
    return renderRows(
      fields.map((k) => [k, cell(data[k])]),
      ['Field', 'Value'],
      kind,
    );
  }
  if (!data.length) return '\n';
  if (typeof data[0] !== 'object' || data[0] === null)
    return data.map(cell).join('\n') + '\n';
  const available = [...new Set(data.flatMap(Object.keys))] as string[];
  const columns =
    options.columns ??
    (options.query
      ? available
      : options.defaultColumns?.length
        ? options.defaultColumns
        : available
            .filter((k) => !/password|secret|key|token/i.test(k))
            .slice(0, 6));
  validateColumns(columns, available);
  return renderRows(
    data.map((row) => columns.map((k) => cell(row[k]))),
    columns,
    kind,
  );
}
function validateColumns(columns: string[], available: string[]) {
  for (const key of columns)
    if (!available.includes(key))
      throw new UsageError(
        `Unknown column ${key}; available fields: ${available.join(', ')}`,
      );
}
function renderRows(rows: string[][], headers: string[], kind: string) {
  if (kind === 'text') return rows.map((r) => r.join('\t')).join('\n') + '\n';
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i]?.length ?? 0)),
  );
  return (
    [headers, ...rows]
      .map((row) =>
        row
          .map((v, i) => v.padEnd(widths[i]))
          .join('  ')
          .trimEnd(),
      )
      .join('\n') + '\n'
  );
}
