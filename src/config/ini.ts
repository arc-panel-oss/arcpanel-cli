import { UsageError } from '../errors/exit-codes.js';
export type Ini = Record<string, Record<string, string>>;
export function parseIni(text: string): Ini {
  const result: Ini = Object.create(null);
  let section: Record<string, string> | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[#;]/.test(line)) continue;
    const header = line.match(/^\[([^\]]+)\]$/);
    if (header) {
      section = result[header[1]] ??= Object.create(null);
      continue;
    }
    const pair = line.match(/^([^=]+?)\s*=\s*(.*)$/);
    if (!section || !pair) throw new UsageError('Invalid INI configuration');
    section[pair[1].trim()] = pair[2].trim();
  }
  return result;
}
export function stringifyIni(ini: Ini): string {
  return Object.entries(ini)
    .map(([name, values]) => {
      if (/[\r\n\[\]]/.test(name)) throw new UsageError('Invalid INI section');
      return (
        `[${name}]\n` +
        Object.entries(values)
          .map(([key, value]) => {
            if (/[\r\n]/.test(value))
              throw new UsageError(
                'Configuration values must be a single line',
              );
            return `${key} = ${value}\n`;
          })
          .join('')
      );
    })
    .join('\n');
}
