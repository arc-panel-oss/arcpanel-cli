import ts from 'typescript';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { operations } from '@arcpanel/sdk';
import { parse } from 'yaml';
import { format, resolveConfig } from 'prettier';
import { generate, kebab, type Field, type CommandEntry } from './manifest.js';

// Reflect the SDK's public types: no second OpenAPI document or runtime fetch.
const program = ts.createProgram(['scripts/sdk-types.ts'], {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  strict: true,
  skipLibCheck: true,
});
const checker = program.getTypeChecker();
const source = program.getSourceFile('scripts/sdk-types.ts')!;
const exports = checker.getExportsOfModule(
  checker.getSymbolAtLocation(source)!,
);
const exportedType = (name: string) =>
  checker.getDeclaredTypeOfSymbol(exports.find((s) => s.name === name)!);
const inputs = exportedType('Inputs'),
  results = exportedType('Results'),
  wire = exportedType('WireOperations');
function property(type: ts.Type, name: string): ts.Type | undefined {
  const symbol = type.getProperty(name);
  return (
    symbol &&
    checker.getNonNullableType(
      checker.getTypeOfSymbolAtLocation(symbol, source),
    )
  );
}
function fields(type?: ts.Type): Field[] {
  if (!type) return [];
  return type.getProperties().map((symbol) => {
    let type = checker.getNonNullableType(
      checker.getTypeOfSymbolAtLocation(symbol, source),
    );
    const array = checker.isArrayType(type);
    if (array) type = checker.getIndexTypeOfType(type, ts.IndexKind.Number)!;
    const types = type.isUnion() ? type.types : [type];
    const literals = types.filter(
      (t) => t.isStringLiteral() || t.isNumberLiteral(),
    );
    const kind = types.every(
      (t) => t.flags & (ts.TypeFlags.Boolean | ts.TypeFlags.BooleanLiteral),
    )
      ? 'boolean'
      : types.every(
            (t) => t.flags & (ts.TypeFlags.Number | ts.TypeFlags.NumberLiteral),
          )
        ? 'number'
        : types.every(
              (t) =>
                t.flags & (ts.TypeFlags.String | ts.TypeFlags.StringLiteral),
            )
          ? 'string'
          : 'object';
    return {
      name: symbol.name,
      flag: kebab(symbol.name),
      type: kind,
      required: !(symbol.flags & ts.SymbolFlags.Optional),
      ...(array ? { array } : {}),
      ...(literals.length === types.length
        ? { enum: literals.map((t) => (t as ts.StringLiteralType).value) }
        : {}),
    };
  });
}
const metadata: Record<string, Partial<CommandEntry>> = {};
for (const [id, operation] of Object.entries(operations)) {
  const input = property(inputs, id)!;
  const bodySymbol = input.getProperty('body');
  // Options of the root program, which commander takes before and after the
  // subcommand; a field of the same name is renamed so it is not swallowed.
  const globals = new Set([
    'version',
    'help',
    'profile',
    'endpoint',
    'ca-bundle',
    'output',
    'query',
    'columns',
    'dry-run',
    'yes',
    'wait',
    'timeout',
    'no-color',
    'debug',
    'insecure',
    'no-retry',
    'out',
    'input-json',
    'non-interactive',
    'access-key-id',
  ]);
  const body = fields(property(input, 'body')).map((f) =>
    globals.has(f.flag!) ? { ...f, flag: `body-${f.flag}` } : f,
  );
  const query = fields(
    property(property(property(wire, id)!, 'parameters')!, 'query'),
  )
    .filter((f) => f.name !== 'dry_run')
    .map((f) => (globals.has(f.flag!) ? { ...f, flag: `query-${f.flag}` } : f));
  const data = property(property(results, id)!, 'data');
  const item =
    data && checker.isArrayType(data)
      ? checker.getIndexTypeOfType(data, ts.IndexKind.Number)
      : data;
  const output = fields(item);
  const safe = output.filter(
    (f) =>
      f.type !== 'object' &&
      !f.array &&
      !/password|secret|key|token/i.test(f.name),
  );
  const preferred = safe.filter((f) =>
    ['id', 'name', ...operation.pathParams].includes(f.name),
  );
  const defaultColumns = [
    ...new Set(
      [...preferred, ...safe.filter((f) => f.required)].map((f) => f.name),
    ),
  ].slice(0, 6);
  metadata[id] = {
    positionals: operation.pathParams.map(
      (name) =>
        fields(input).find((f) => f.name === name) ?? {
          name,
          type: 'string',
          required: true,
        },
    ),
    flags: [
      ...query
        .filter((f) => f.type !== 'object')
        .map((f) => ({ ...f, target: 'query' as const })),
      ...body
        .filter((f) => f.type !== 'object')
        .map((f) => ({ ...f, target: 'body' as const })),
    ],
    bodyFields: body,
    bodyRequired: Boolean(
      bodySymbol && !(bodySymbol.flags & ts.SymbolFlags.Optional),
    ),
    defaultColumns,
    availableColumns: output.map((f) => f.name),
  };
}
const commands = generate(
  operations,
  parse(readFileSync('overrides/commands.yaml', 'utf8')),
  metadata,
);
for (const command of commands)
  for (const column of command.defaultColumns)
    if (
      command.availableColumns.length &&
      !command.availableColumns.includes(column)
    )
      throw new Error(
        `${command.operationId}: unknown default column ${column}; available: ${command.availableColumns.join(', ')}`,
      );
const sdkPackage = JSON.parse(
  readFileSync('node_modules/@arcpanel/sdk/package.json', 'utf8'),
);
mkdirSync('src/generated', { recursive: true });
const errorType = exportedType('ErrorCodes');
const generatedFiles = {
  'commands.json': commands,
  'version.json': {
    sdkVersion: sdkPackage.version,
    document: sdkPackage.arcpanel.document,
    minPanelVersion: sdkPackage.arcpanel.minPanelVersion,
  },
  'error-codes.json': (errorType.isUnion() ? errorType.types : [errorType]).map(
    (t) => (t as ts.StringLiteralType).value,
  ),
};
const prettierConfig = await resolveConfig('.');
for (const [name, value] of Object.entries(generatedFiles))
  writeFileSync(
    `src/generated/${name}`,
    await format(JSON.stringify(value), { ...prettierConfig, parser: 'json' }),
  );
console.log(
  `Generated ${commands.length} commands from SDK ${sdkPackage.version}`,
);
