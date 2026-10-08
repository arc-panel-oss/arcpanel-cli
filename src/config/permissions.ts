import { stat } from 'node:fs/promises';
export async function checkPermissions(path: string): Promise<void> {
  if (process.platform === 'win32') return;
  try {
    if ((await stat(path)).mode & 0o077)
      process.stderr.write(
        'Warning: credentials file is readable by other users; use chmod 600.\n',
      );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
