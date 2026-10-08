import { createInterface } from 'node:readline/promises';
import { UsageError } from '../errors/exit-codes.js';
export async function prompt(
  label: string,
  fallback = '',
  secret = false,
): Promise<string> {
  if (!process.stdin.isTTY)
    throw new UsageError(
      'A terminal is required; use --non-interactive or --yes',
    );
  if (!secret) {
    const rl = createInterface({
      input: process.stdin,
      output: process.stderr,
    });
    try {
      const value = await rl.question(
        `${label}${fallback ? ` [${fallback}]` : ''}: `,
      );
      return value || fallback;
    } finally {
      rl.close();
    }
  }
  process.stderr.write(`${label}: `);
  return new Promise((resolve, reject) => {
    let value = '';
    const wasRaw = process.stdin.isRaw;
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const cleanup = () => {
      process.stdin.off('data', read);
      process.stdin.setRawMode(wasRaw);
      process.stdin.pause();
      process.stderr.write('\n');
    };
    const read = (chunk: Buffer) => {
      for (const char of chunk.toString()) {
        if (char === '\u0003') {
          cleanup();
          reject(new DOMException('Interrupted', 'AbortError'));
          return;
        }
        if (char === '\r' || char === '\n') {
          cleanup();
          resolve(value || fallback);
          return;
        }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else if (char >= ' ') value += char;
      }
    };
    process.stdin.on('data', read);
  });
}
