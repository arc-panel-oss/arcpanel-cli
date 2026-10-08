import { readdir, stat, open } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import type { Client } from '@arcpanel/sdk';
import { UsageError } from '../errors/exit-codes.js';
export async function uploadFiles(
  client: Client,
  user: string,
  path: string,
  flags: Record<string, any>,
  signal: AbortSignal,
) {
  const info = await stat(path);
  const files: string[] = [];
  async function walk(dir: string) {
    for (const item of await readdir(dir, { withFileTypes: true })) {
      if (item.isSymbolicLink())
        throw new UsageError('Folder uploads do not follow symbolic links');
      const p = join(dir, item.name);
      if (item.isDirectory()) await walk(p);
      else if (item.isFile()) files.push(p);
    }
  }
  if (info.isDirectory()) await walk(path);
  else if (info.isFile()) files.push(path);
  else throw new UsageError('Upload source must be a file or folder');
  const results = [];
  for (const file of files) {
    const details = await stat(file);
    const handle = await open(file, 'r');
    try {
      results.push(
        await client.uploadFile({
          user,
          name: basename(file),
          size: details.size,
          modifiedAt: Math.floor(details.mtimeMs / 1000),
          path: flags.path,
          relativePath: info.isDirectory()
            ? relative(path, file).split(sep).join('/')
            : undefined,
          onConflict: flags.onConflict ?? 'fail',
          dryRun: flags.dryRun,
          concurrency: 4,
          signal,
          source: async (start, end) => {
            const data = Buffer.alloc(end - start);
            const { bytesRead } = await handle.read(
              data,
              0,
              data.length,
              start,
            );
            if (bytesRead !== data.length)
              throw new Error('Upload source changed during transfer');
            return data;
          },
          onProgress: (sent, total) => {
            if (process.stderr.isTTY)
              process.stderr.write(
                `\rUpload ${basename(file)}: ${sent}/${total} bytes`,
              );
          },
        }),
      );
    } finally {
      await handle.close();
      if (process.stderr.isTTY) process.stderr.write('\n');
    }
  }
  return results.length === 1 ? results[0] : results;
}
