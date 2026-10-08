import { Command, Option, CommanderError } from 'commander';
import { ArcPanelTimeoutError } from '@arcpanel/sdk';
import manifestJson from './generated/commands.json' with { type: 'json' };
import version from './generated/version.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };
import type { CommandEntry } from '../scripts/manifest.js';
import { resolveProfile, listProfiles } from './config/profiles.js';
import { format } from './output/format.js';
import { flagsToRequest } from './runtime/flags-to-request.js';
import { clientFor, requestScope } from './runtime/client.js';
import { confirm } from './runtime/confirm.js';
import { finishOperation } from './runtime/wait.js';
import { writeDownload } from './runtime/download.js';
import { UsageError, exitCode, renderError } from './errors/exit-codes.js';

const manifest = manifestJson as CommandEntry[];
const program = new Command()
  .name('arc')
  .description('Operate ArcPanel servers through REST API v2')
  .version(
    `${pkg.version} (SDK ${version.sdkVersion}; document ${version.document})`,
  )
  .exitOverride();
program.configureOutput({
  writeErr: () => {},
  writeOut: (text) => process.stdout.write(text),
});
for (const option of [
  '--profile <name>',
  '--endpoint <url>',
  '--ca-bundle <path>',
  '--output <format>',
  '--query <expression>',
  '--columns <fields>',
  '--dry-run',
  '--yes',
  '--wait',
  '--timeout <seconds>',
  '--no-color',
  '--debug',
  '--insecure',
  '--no-retry',
  '--out <file>',
  '--input-json <json>',
  '--non-interactive',
  '--access-key-id <id>',
])
  program.option(option);
const controller = new AbortController();
process.once('SIGINT', () => {
  controller.abort(new DOMException('Interrupted', 'AbortError'));
  process.exitCode = 130;
});
let scope: ReturnType<typeof requestScope> | undefined;
let waiting = false;
function begin(flags: Record<string, any>) {
  scope ??= requestScope(
    Boolean(flags.debug),
    controller,
    flags.retry !== false,
  );
}
function validateFlags(flags: Record<string, any>) {
  if (flags.output && !['table', 'json', 'yaml', 'text'].includes(flags.output))
    throw new UsageError('Output must be table, json, yaml or text');
  if (
    flags.timeout !== undefined &&
    (!Number.isFinite(Number(flags.timeout)) || Number(flags.timeout) <= 0)
  )
    throw new UsageError('--timeout must be positive seconds');
}
async function output(
  body: any,
  flags: Record<string, any>,
  defaults?: string[],
  profileOutput?: string,
  entry?: Pick<CommandEntry, 'defaultOutput' | 'linesField'>,
) {
  process.stdout.write(
    format(
      body,
      flags.output ??
        entry?.defaultOutput ??
        profileOutput ??
        (process.stdout.isTTY ? 'table' : 'json'),
      {
        query: flags.query,
        columns: flags.columns?.split(','),
        defaultColumns: defaults,
        lines: entry?.linesField,
      },
    ),
  );
}
const configureCommand = program
  .command('configure')
  .description('Configure a panel profile');
configureCommand.action(async (_options, command: Command) => {
  const flags = command.optsWithGlobals();
  validateFlags(flags);
  begin(flags);
  const { configure } = await import('./commands/configure.js');
  const result = await configure(flags);
  await output(result.body, flags, undefined, result.profile.output);
});
configureCommand
  .command('list')
  .description('List profiles without credentials')
  .action(async (_options, command: Command) => {
    const flags = command.optsWithGlobals();
    await output({ data: await listProfiles() }, flags, [
      'name',
      'endpoint',
      'ca_bundle',
      'output',
      'credentials',
    ]);
  });
program
  .command('whoami')
  .description('getMe · GET /me')
  .action(async (_options, command: Command) => {
    const flags = command.optsWithGlobals();
    validateFlags(flags);
    const profile = await resolveProfile(flags);
    begin(flags);
    const client = await clientFor(profile, flags);
    await output(
      await client.account.getMe({}, { signal: controller.signal }),
      flags,
      undefined,
      profile.output,
    );
  });
program
  .command('completion')
  .argument('<shell>')
  .action(async (shell: string) => {
    const { completion } = await import('./commands/completion.js');
    process.stdout.write(completion(shell, manifest));
  });
const resources = new Map<string, Command>();
const resourceCommands = new WeakSet<Command>();
const generatedCommands = new WeakSet<Command>();
function resource(name: string) {
  let cmd = resources.get(name);
  if (!cmd) {
    cmd = program.command(name);
    resources.set(name, cmd);
    resourceCommands.add(cmd);
  }
  return cmd;
}
program
  .command('commands')
  .description('List the commands of arc with their operations and flags')
  .option('--resource <name>')
  .action(async (_options, command: Command) => {
    const flags = command.optsWithGlobals();
    validateFlags(flags);
    const { listCommands, selectResource } =
      await import('./commands/commands.js');
    const list = selectResource(
      listCommands(program, manifest, generatedCommands, resourceCommands),
      flags.resource,
    );
    process.stdout.write(
      format(list, flags.output ?? (process.stdout.isTTY ? 'table' : 'json'), {
        query: flags.query,
        columns: flags.columns?.split(','),
        defaultColumns: ['resource', 'action', 'dryRun', 'confirmation'],
      }),
    );
  });
for (const entry of manifest) {
  if (entry.replacement) continue;
  const command = resource(entry.resource)
    .command(entry.action)
    .description(
      `${entry.operationId} · ${entry.method} ${entry.path}; dry-run: ${entry.dryRun ? 'yes' : 'no'}; queued: ${entry.async ? 'yes' : 'no'}`,
    );
  generatedCommands.add(command);
  for (const arg of entry.positionals) command.argument(`<${arg.name}>`);
  for (const field of entry.flags) {
    if (field.type === 'boolean') {
      command.addOption(new Option(`--${field.flag}`));
      command.addOption(new Option(`--no-${field.flag}`));
    } else {
      const opt = new Option(`--${field.flag} <value>`);
      if (field.enum) opt.choices(field.enum.map(String));
      if (field.array)
        opt.argParser((value, previous: string[] = []) => [...previous, value]);
      command.addOption(opt);
    }
  }
  command.action(async (...arguments_: any[]) => {
    const cmd = arguments_.at(-1) as Command;
    const flags = cmd.optsWithGlobals();
    validateFlags(flags);
    if (flags.dryRun && !entry.dryRun)
      throw new UsageError(`${entry.operationId} does not support --dry-run`);
    const columns = flags.columns?.split(',');
    if (columns && entry.availableColumns.length)
      for (const c of columns)
        if (!entry.availableColumns.includes(c))
          throw new UsageError(
            `Unknown column ${c}; available fields: ${entry.availableColumns.join(', ')}`,
          );
    const params = await flagsToRequest(
      entry,
      arguments_.slice(0, entry.positionals.length),
      flags,
    );
    if (
      entry.kind !== 'json' &&
      !flags.dryRun &&
      !flags.out &&
      process.stdout.isTTY
    )
      throw new UsageError(
        'Binary output needs --out FILE or redirected stdout',
      );
    if (entry.confirmation)
      await confirm(`${entry.resource} ${entry.action}`, flags);
    const profile = await resolveProfile(flags);
    begin(flags);
    const client = await clientFor(profile, flags);
    const call = (client as any)[entry.namespace][entry.operationId];
    waiting = Boolean(flags.wait);
    let result = await call(params, {
      signal: controller.signal,
      ...(flags.dryRun ? { dryRun: true } : {}),
    });
    if (entry.kind !== 'json' && !flags.dryRun) {
      const deadline =
        Date.now() +
        (flags.timeout === undefined ? 600000 : Number(flags.timeout) * 1000);
      while (result.queued) {
        if (!flags.wait) {
          await output({ data: result.task }, flags, undefined, profile.output);
          process.stderr.write(
            `Remote download queued; add --wait (arc tasks wait ${result.task.id})\n`,
          );
          process.exitCode = 9;
          return;
        }
        const remaining = deadline - Date.now();
        if (remaining <= 0)
          throw new ArcPanelTimeoutError(
            Number(flags.timeout ?? 600) * 1000,
            result.task,
          );
        await result.wait({
          ...(await import('./runtime/wait.js')).waitOptions(
            flags,
            controller.signal,
          ),
          timeout: remaining,
        });
        result = await call(params, { signal: controller.signal });
      }
      if (result.queued === false) result = result.data;
      await writeDownload(result, flags.out, controller.signal);
      return;
    }
    const taskResponse = Boolean(result?.queued);
    result = await finishOperation(result, flags, controller.signal);
    await output(
      result,
      flags,
      flags.dryRun
        ? undefined
        : taskResponse
          ? ['id', 'kind', 'status']
          : entry.defaultColumns,
      profile.output,
      flags.dryRun ? undefined : entry,
    );
  });
}
resource('tasks')
  .command('wait')
  .argument('<id>')
  .action(async (id: string, _opts, command: Command) => {
    const flags = command.optsWithGlobals();
    validateFlags(flags);
    waiting = true;
    const profile = await resolveProfile(flags);
    begin(flags);
    const client = await clientFor(profile, flags);
    const { waitTask } = await import('./runtime/wait.js');
    await output(
      await waitTask(client, id, flags, controller.signal),
      flags,
      undefined,
      profile.output,
    );
  });
resource('files')
  .command('upload')
  .argument('<user>')
  .argument('<local-path>')
  .option('--path <directory>')
  .addOption(
    new Option('--on-conflict <policy>').choices([
      'fail',
      'skip',
      'overwrite',
      'rename',
    ]),
  )
  .action(async (user: string, path: string, _opts, command: Command) => {
    const flags = command.optsWithGlobals();
    validateFlags(flags);
    if (flags.onConflict === 'overwrite')
      await confirm('files upload overwrite', flags);
    const profile = await resolveProfile(flags);
    begin(flags);
    const client = await clientFor(profile, flags);
    const { uploadFiles } = await import('./commands/files-upload.js');
    await output(
      await uploadFiles(client, user, path, flags, controller.signal),
      flags,
      undefined,
      profile.output,
    );
  });
async function main() {
  try {
    await program.parseAsync(process.argv);
    if (process.argv.length === 2) program.outputHelp();
  } catch (error) {
    if (error instanceof CommanderError) {
      if (
        error.code !== 'commander.helpDisplayed' &&
        error.code !== 'commander.version'
      ) {
        process.stderr.write(
          renderError(
            new UsageError(error.message.replace(/^error: /, '')),
            program.opts().output === 'json',
          ),
        );
        process.exitCode = 2;
      }
    } else {
      process.stderr.write(
        renderError(error, program.opts().output === 'json', scope?.lastId),
      );
      process.exitCode = exitCode(error, waiting);
    }
  } finally {
    scope?.close();
  }
}
void main();
