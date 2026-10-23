import type { Field, CommandInput } from '../src/runtime/flags-to-request.js';
export interface CommandEntry extends CommandInput {
  operationId: string;
  resource: string;
  action: string;
  replacement?: string;
  method: string;
  path: string;
  namespace: string;
  dryRun: boolean;
  async: boolean;
  kind: string;
  confirmation: boolean;
  defaultColumns: string[];
  availableColumns: string[];
  /** Output format when neither --output nor the profile names one (log commands: text). */
  defaultOutput?: string;
  /** Field of `data` with log lines, printed one per line in table and text output. */
  linesField?: string;
}
interface Operation {
  tag: string;
  method: string;
  path: string;
  namespace: string;
  dryRun: boolean;
  async: boolean;
  kind: string;
  pathParams: readonly string[];
}
export interface Overrides {
  tags?: Record<string, { resource: string; noun: string }>;
  operations?: Record<string, Partial<CommandEntry>>;
}
export function kebab(value: string): string {
  return value
    .replace(/Nodejs/gi, 'Node')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/\./g, '')
    .replace(/[ _]+/g, '-')
    .toLowerCase();
}
function singular(value: string) {
  return value.endsWith('ies')
    ? value.slice(0, -3) + 'y'
    : value.endsWith('sses')
      ? value.slice(0, -2)
      : value.endsWith('s') && !value.endsWith('ss')
        ? value.slice(0, -1)
        : value;
}
export function deriveName(
  id: string,
  tag: string,
  override?: { resource: string; noun: string },
) {
  const resource = override?.resource ?? kebab(tag);
  const words = kebab(override?.noun ?? tag).split('-');
  const actionWords = kebab(id).split('-');
  for (let start = 0; start <= actionWords.length - words.length; start++) {
    if (
      words.every(
        (word, i) => singular(word) === singular(actionWords[start + i]),
      )
    ) {
      actionWords.splice(start, words.length);
      break;
    }
  }
  return { resource, action: actionWords.join('-') || kebab(id) };
}
export function generate(
  table: Record<string, Operation>,
  overrides: Overrides,
  metadata: Record<string, Partial<CommandEntry>> = {},
): CommandEntry[] {
  for (const name of Object.keys(overrides.operations ?? {}))
    if (!(name in table)) throw new Error(`Stale operation override ${name}`);
  for (const tag of Object.keys(overrides.tags ?? {}))
    if (!Object.values(table).some((op) => op.tag === tag))
      throw new Error(`Stale tag override ${tag}`);
  const seen = new Set<string>();
  return Object.entries(table).map(([operationId, op]) => {
    const names = deriveName(operationId, op.tag, overrides.tags?.[op.tag]);
    const result: CommandEntry = {
      operationId,
      ...names,
      method: op.method,
      path: op.path,
      namespace: op.namespace,
      dryRun: op.dryRun,
      async: op.async,
      kind: op.kind,
      positionals: op.pathParams.map((name) => ({
        name,
        type: 'string',
        required: true,
      })),
      flags: [],
      confirmation:
        /^(delete|remove|purge|clear|suspend|restore|restart|stop)(-|$)/.test(
          names.action,
        ),
      defaultColumns: [],
      availableColumns: [],
      ...metadata[operationId],
      ...overrides.operations?.[operationId],
    };
    if (!result.replacement) {
      const key = `${result.resource}/${result.action}`;
      if (seen.has(key)) throw new Error(`Command collision ${key}`);
      seen.add(key);
    }
    return result;
  });
}
export type { Field };
