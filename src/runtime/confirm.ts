import { prompt } from './prompt.js';
import { UsageError } from '../errors/exit-codes.js';
export async function confirm(label: string, flags: Record<string, any>) {
  if (flags.dryRun || flags.yes) return;
  if (!process.stdin.isTTY)
    throw new UsageError(
      'Confirmation required; pass --yes or preview with --dry-run',
    );
  if (!/^y(es)?$/i.test(await prompt(`Run ${label}? [y/N]`)))
    throw new UsageError('Cancelled');
}
