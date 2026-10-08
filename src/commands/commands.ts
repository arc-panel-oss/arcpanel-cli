import type { Command, Option } from 'commander';
import type { CommandEntry } from '../../scripts/manifest.js';
import { UsageError } from '../errors/exit-codes.js';

// `arc commands` (E37 §4.3): every command with what an agent needs to call it
// correctly. Generated commands come from the manifest; hand-written ones and
// the global flags are read from the parser so the list cannot drift from it.
export interface ListedFlag {
  name: string;
  type: string;
  required: boolean;
  enum?: (string | number | boolean)[];
}
export interface ListedCommand {
  resource: string | null;
  action: string | null;
  operationId: string | null;
  method: string | null;
  path: string | null;
  positionals: string[];
  flags: ListedFlag[];
  dryRun: boolean;
  confirmation: boolean;
  async: boolean;
  kind: string;
}

/** What the parser cannot tell about the hand-written commands. */
const HAND_WRITTEN: Record<string, Partial<ListedCommand>> = {
  whoami: { operationId: 'getMe', method: 'GET', path: '/me', kind: 'json' },
  'tasks wait': {
    operationId: 'getTask',
    method: 'GET',
    path: '/tasks/{id}',
    kind: 'json',
  },
  'files upload': {
    operationId: 'startUpload',
    method: 'POST',
    path: '/users/{user}/files/uploads',
    dryRun: true,
    kind: 'json',
  },
};

function optionFlag(option: Option): ListedFlag {
  const flag: ListedFlag = {
    name: (option.long ?? option.short ?? '').replace(/^-+/, ''),
    type: option.isBoolean() || option.negate ? 'boolean' : 'string',
    required: option.mandatory,
  };
  if (option.argChoices) flag.enum = option.argChoices;
  return flag;
}

function fromEntry(entry: CommandEntry): ListedCommand {
  return {
    resource: entry.resource,
    action: entry.action,
    operationId: entry.operationId,
    method: entry.method,
    path: entry.path,
    positionals: entry.positionals.map((p) => p.name),
    flags: entry.flags.map((f) => {
      const flag: ListedFlag = {
        name: f.flag ?? f.name,
        type: f.array ? `${f.type}[]` : f.type,
        required: Boolean(f.required),
      };
      if (f.enum) flag.enum = f.enum;
      return flag;
    }),
    dryRun: entry.dryRun,
    confirmation: entry.confirmation,
    async: entry.async,
    kind: entry.kind,
  };
}

function fromParser(command: Command, names: string[]): ListedCommand {
  const known = HAND_WRITTEN[names.join(' ')] ?? {};
  return {
    resource: names[0]!,
    action: names[1] ?? null,
    operationId: null,
    method: null,
    path: null,
    positionals: command.registeredArguments.map((a) => a.name()),
    flags: command.options.map(optionFlag),
    dryRun: false,
    confirmation: false,
    async: false,
    kind: 'local',
    ...known,
  };
}

export function listCommands(
  program: Command,
  manifest: CommandEntry[],
  generated: WeakSet<Command>,
  resources: WeakSet<Command>,
): ListedCommand[] {
  const global: ListedCommand = {
    resource: null,
    action: null,
    operationId: null,
    method: null,
    path: null,
    positionals: [],
    flags: program.options.map(optionFlag),
    dryRun: false,
    confirmation: false,
    async: false,
    kind: 'global',
  };
  const handWritten: ListedCommand[] = [];
  const walk = (parent: Command, names: string[]) => {
    for (const command of parent.commands) {
      if (generated.has(command)) continue;
      const path = [...names, command.name()];
      if (!resources.has(command)) handWritten.push(fromParser(command, path));
      walk(command, path);
    }
  };
  walk(program, []);
  return [
    global,
    ...manifest.filter((e) => !e.replacement).map(fromEntry),
    ...handWritten,
  ];
}

export function selectResource(
  commands: ListedCommand[],
  resource?: string,
): ListedCommand[] {
  if (resource === undefined) return commands;
  const selected = commands.filter((c) => c.resource === resource);
  if (!selected.length)
    throw new UsageError(
      `Unknown resource ${resource}; run arc commands to list them`,
    );
  return selected;
}
