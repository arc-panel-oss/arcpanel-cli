import { createClient, ArcPanelError } from '@arcpanel/sdk';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Profile } from '../config/profiles.js';
import { UsageError } from '../errors/exit-codes.js';
import manifest from '../generated/commands.json' with { type: 'json' };
export function requestScope(
  debug: boolean,
  controller: AbortController,
  retry: boolean,
) {
  const prefix = `arc-${randomBytes(4).toString('hex')}`;
  let counter = 0,
    lastId: string | undefined;
  const original = globalThis.fetch;
  const limitedPolls = new Map<string, number>();
  const routes = manifest.map((c) => ({
    method: c.method,
    path: c.path,
    regex: new RegExp(
      '^/api/v2' +
        c.path
          .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
          .replace(/\{[^}]+\}/g, '[^/]+') +
        '$',
    ),
  }));
  globalThis.fetch = async (input, init) => {
    const id = (lastId = `${prefix}-${++counter}`);
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    headers.set('X-Request-Id', id);
    const start = performance.now();
    const method =
      init?.method ?? (input instanceof Request ? input.method : 'GET');
    const pathname = new URL(
      input instanceof Request ? input.url : String(input),
    ).pathname;
    const template =
      routes.find((r) => r.method === method && r.regex.test(pathname))?.path ??
      '[unknown route]';
    let status: number | undefined;
    try {
      const response = await original(input, { ...init, headers });
      status = response.status;
      // The SDK also retries in its polling loop. Bound that loop to C9.
      if (template === '/tasks/{id}' && status === 429) {
        const count = (limitedPolls.get(pathname) ?? 0) + 1;
        limitedPolls.set(pathname, count);
        if (count >= (retry ? 4 : 1))
          controller.abort(
            new ArcPanelError(
              429,
              {
                code: 'E_RATE_LIMIT',
                message: 'Task polling rate limit exceeded',
              },
              id,
            ),
          );
      } else limitedPolls.delete(pathname);
      return response;
    } finally {
      if (debug)
        process.stderr.write(
          JSON.stringify({
            method,
            route: template,
            ...(status !== undefined ? { status } : {}),
            elapsedMs: Math.round(performance.now() - start),
            requestId: id,
          }) + '\n',
        );
    }
  };
  return {
    get lastId() {
      return lastId;
    },
    close() {
      globalThis.fetch = original;
    },
  };
}
export async function clientFor(
  profile: Profile,
  flags: Record<string, any>,
  caOverride?: string,
) {
  if (!profile.endpoint || !profile.accessKeyId || !profile.secretKey)
    throw new UsageError(
      'Configure an endpoint and credentials with arc configure or ARCPANEL_* variables',
    );
  try {
    const url = new URL(profile.endpoint);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !['', '/', '/api/v2', '/api/v2/'].includes(url.pathname)
    )
      throw new Error();
  } catch {
    throw new UsageError(
      'Endpoint must be an HTTP(S) panel origin without credentials, query or fragment',
    );
  }
  if (profile.insecure)
    process.stderr.write(
      'Warning: --insecure disables TLS certificate verification for this call.\n',
    );
  const timeout =
    flags.timeout === undefined ? 30000 : Number(flags.timeout) * 1000;
  if (!Number.isFinite(timeout) || timeout <= 0)
    throw new UsageError('--timeout must be a positive number of seconds');
  return createClient({
    endpoint: profile.endpoint,
    accessKeyId: profile.accessKeyId,
    secretKey: profile.secretKey,
    ...(caOverride !== undefined
      ? { ca: caOverride }
      : profile.caBundle
        ? { ca: await readFile(profile.caBundle) }
        : {}),
    insecureSkipTlsVerify: profile.insecure,
    timeout,
    retry: { max: flags.retry === false ? 0 : 3 },
    userAgent: 'arc/0.1.0',
    onWarning: (message) => process.stderr.write(message + '\n'),
  });
}
