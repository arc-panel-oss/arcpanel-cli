import { createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Download } from '@arcpanel/sdk';
export async function writeDownload(
  download: Download,
  path?: string,
  signal?: AbortSignal,
) {
  let bytes = 0;
  const progress = new Transform({
    transform(chunk, _encoding, done) {
      bytes += chunk.length;
      if (process.stderr.isTTY)
        process.stderr.write(
          `\rDownloaded ${bytes}${download.size ? `/${download.size}` : ''} bytes`,
        );
      done(null, chunk);
    },
  });
  const temp = path ? `${path}.${randomUUID()}.part` : undefined;
  try {
    await pipeline(
      Readable.fromWeb(download.body as any),
      progress,
      temp
        ? createWriteStream(temp, { flags: 'wx', mode: 0o600 })
        : process.stdout,
      { signal },
    );
    if (temp && path) await rename(temp, path);
  } catch (error) {
    if (temp) await rm(temp, { force: true });
    throw error;
  } finally {
    if (process.stderr.isTTY) process.stderr.write('\n');
  }
}
