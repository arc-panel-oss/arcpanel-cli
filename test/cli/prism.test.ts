import { createServer, request } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, afterAll, it, expect } from 'vitest';
import { createServer as createPrismServer } from '@stoplight/prism-http-server';
import { getHttpOperationsFromSpec } from '@stoplight/prism-http';
import { createLogger } from '@stoplight/prism-core';
let prism: ReturnType<typeof createPrismServer>, dir: string, endpoint: string;
let prismPort: number;
const gateway = createServer((req, res) => {
  const upstream = request(
    {
      host: '127.0.0.1',
      port: prismPort,
      path: req.url!.replace(/^\/api\/v2/, ''),
      method: req.method,
      headers: req.headers,
    },
    (response) => {
      res.writeHead(response.statusCode!, {
        ...response.headers,
        'arcpanel-version': '2.0.0',
      });
      response.pipe(res);
    },
  );
  upstream.on('error', () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
});
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'arc-prism-'));
  const operations = await getHttpOperationsFromSpec(
    process.env.ARCPANEL_TEST_OPENAPI ?? '../arcpanel-sdk/openapi/openapi.json',
  );
  prism = createPrismServer(operations, {
    cors: false,
    config: {
      validateRequest: true,
      validateResponse: true,
      checkSecurity: true,
      errors: true,
      mock: { dynamic: false },
      isProxy: false,
      upstreamProxy: undefined,
    },
    components: { logger: createLogger('cli-test', {}, { write: () => {} }) },
  });
  prismPort = Number(new URL(await prism.listen(0, '127.0.0.1')).port);
  await new Promise<void>((resolve) => gateway.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${(gateway.address() as any).port}`;
});
afterAll(async () => {
  gateway.closeAllConnections();
  gateway.close();
  await prism?.close();
});
it.each(['json', 'yaml', 'table', 'text'])(
  'built CLI handles %s output against Prism',
  async (output) => {
    const result = await new Promise<{
      out: string;
      err: string;
      code: number | null;
    }>((resolve) => {
      const child = spawn(
        process.execPath,
        ['bin/arc.js', 'users', 'list', '--limit', '1', '--output', output],
        {
          env: {
            ...process.env,
            ARCPANEL_CONFIG_FILE: join(dir, 'config'),
            ARCPANEL_SHARED_CREDENTIALS_FILE: join(dir, 'credentials'),
            ARCPANEL_ENDPOINT: endpoint,
            ARCPANEL_ACCESS_KEY_ID: 'prism-id',
            ARCPANEL_SECRET_KEY: 'prism-secret',
          },
          stdio: 'pipe',
        },
      );
      let out = '',
        err = '';
      child.stdout.on('data', (c) => (out += c));
      child.stderr.on('data', (c) => (err += c));
      child.stdin.end();
      child.on('close', (code) => resolve({ out, err, code }));
    });
    expect(result.code, result.err).toBe(0);
    expect(result.err).toBe('');
    expect(result.out).toMatchSnapshot();
  },
);
