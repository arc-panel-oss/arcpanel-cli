import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, afterAll, it, expect } from 'vitest';
let endpoint: string, dir: string;
let handler: (req: IncomingMessage, res: ServerResponse) => void;
const requests: { url: string; id: string; body: string }[] = [];
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  requests.push({
    url: req.url!,
    id: String(req.headers['x-request-id']),
    body,
  });
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Request-Id', String(req.headers['x-request-id']));
  res.setHeader('ArcPanel-Version', '2.0.0');
  handler(req, res);
});
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'arc-cli-'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => server.close());
export function run(
  args: string[],
  env: Record<string, string> = {},
  input?: string,
): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['bin/arc.js', ...args], {
      env: {
        ...process.env,
        ARCPANEL_ENDPOINT: endpoint,
        ARCPANEL_ACCESS_KEY_ID: 'fake-id',
        ARCPANEL_SECRET_KEY: 'fake-secret',
        ARCPANEL_CONFIG_FILE: join(dir, 'config'),
        ARCPANEL_SHARED_CREDENTIALS_FILE: join(dir, 'credentials'),
        ...env,
      },
      stdio: 'pipe',
    });
    let out = '',
      err = '';
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (err += c));
    child.stdin.end(input);
    child.on('close', (code) => resolve({ code, out, err }));
  });
}
it('runs generated commands with arrays, booleans, input JSON and clean formats', async () => {
  handler = (_req, res) =>
    res.end(
      JSON.stringify({
        data: [{ name: 'alice', role: 'admin' }],
        meta: { total: 1 },
      }),
    );
  for (const [format, expected] of [
    ['text', 'alice\tadmin\n'],
    ['json', '"total": 1'],
    ['yaml', 'total: 1'],
    ['table', 'name   role'],
  ]) {
    const result = await run([
      'users',
      'list',
      '--output',
      format,
      '--columns',
      'name,role',
    ]);
    expect(result.code, result.err).toBe(0);
    expect(result.out).toContain(expected);
    expect(result.err).toBe('');
  }
  const before = requests.length;
  const result = await run(
    [
      'users',
      'create',
      '--input-json',
      '-',
      '--no-login-disabled',
      '--dry-run',
    ],
    {},
    JSON.stringify({
      username: 'alice',
      password: 'fake-password',
      email: 'alice@example.test',
      name: 'Alice',
      package: 'default',
      login_disabled: true,
    }),
  );
  expect(result.code, result.err).toBe(0);
  expect(requests[before].url).toContain('dry_run=1');
  expect(JSON.parse(requests[before].body).login_disabled).toBe(false);
});
it('blocks destructive changes without a terminal and rejects invalid usage before requests', async () => {
  const before = requests.length;
  for (const args of [
    ['users', 'delete', 'alice'],
    ['users', 'list', '--unknown'],
    ['users', 'list', '--limit', 'NaN'],
    ['users', 'list', '--dry-run'],
    ['users', 'list', '--columns', 'does-not-exist', '--output', 'table'],
  ]) {
    const result = await run(args);
    expect(result.code, result.err).toBe(2);
    expect(result.out).toBe('');
  }
  expect(requests).toHaveLength(before);
});
it('prints structured API errors and request ids without leaking debug values', async () => {
  handler = (_req, res) => {
    res.statusCode = 422;
    res.end(
      JSON.stringify({
        error: {
          code: 'E_VALIDATION',
          message: 'Invalid value',
          fields: { email: ['Invalid email'] },
          applied: ['step'],
        },
      }),
    );
  };
  const result = await run([
    'web-domains',
    'get',
    'sensitive-user',
    'private.example',
    '--debug',
    '--output',
    'json',
  ]);
  expect(result.code).toBe(6);
  expect(result.out).toBe('');
  const lines = result.err
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
  expect(lines.at(-1)).toMatchObject({
    code: 'E_VALIDATION',
    fields: { email: ['Invalid email'] },
    applied: ['step'],
    status: 422,
  });
  expect(result.err).not.toMatch(
    /sensitive-user|private\.example|fake-secret|fake-id|Authorization/,
  );
  expect(lines.at(-1).requestId).toMatch(/^arc-[0-9a-f]{8}-\d+$/);
});
it('retries 429, assigns an id to every attempt, and honors --no-retry', async () => {
  let attempts = 0;
  handler = (_req, res) => {
    if (++attempts < 3) {
      res.statusCode = 429;
      res.setHeader('Retry-After', '0');
      res.end(
        JSON.stringify({
          error: { code: 'E_RATE_LIMIT', message: 'Try again' },
        }),
      );
    } else res.end('{"data":[]}');
  };
  const before = requests.length;
  expect((await run(['users', 'list'])).code).toBe(0);
  const ids = requests.slice(before).map((r) => r.id);
  expect(new Set(ids).size).toBe(3);
  expect(new Set(ids.map((id) => id.replace(/-\d+$/, ''))).size).toBe(1);
  attempts = 0;
  expect((await run(['users', 'list', '--no-retry'])).code).toBe(7);
  expect(attempts).toBe(1);
});
it('follows queued tasks, prints the final task and streams binary downloads', async () => {
  const task = {
    id: 'task1',
    kind: 'test',
    status: 'queued',
    exit_code: null,
    error: null,
    started_at: null,
    finished_at: null,
    queued_at: null,
    log: '',
    args: null,
    resource: null,
  };
  handler = (req, res) => {
    if (req.url!.endsWith('/tasks/task1'))
      res.end(
        JSON.stringify({
          data: { ...task, status: 'succeeded', exit_code: 0 },
        }),
      );
    else {
      res.statusCode = 202;
      res.setHeader('Location', '/api/v2/tasks/task1');
      res.end(JSON.stringify({ data: task }));
    }
  };
  const result = await run([
    'web-domains',
    'request-lets-encrypt',
    'alice',
    'example.test',
    '--wait',
  ]);
  expect(result.code, result.err).toBe(0);
  expect(JSON.parse(result.out).data.status).toBe('succeeded');
  expect(result.err).toContain('succeeded');
  const tableTask = await run([
    'server',
    'set-plugin',
    'example',
    '--enabled',
    '--output',
    'table',
  ]);
  expect(tableTask.code, tableTask.err).toBe(0);
  expect(tableTask.out).toContain('task1');
  expect(tableTask.err).toContain('arc tasks wait task1');
  handler = (_req, res) => {
    res.setHeader('Content-Type', 'application/gzip');
    res.end(Buffer.from([1, 2, 3]));
  };
  const output = join(dir, 'db.gz');
  expect(
    (await run(['databases', 'dump', 'alice', 'db', '--out', output])).code,
  ).toBe(0);
  expect(await readFile(output)).toEqual(Buffer.from([1, 2, 3]));
});
it('configures non-interactively, validates before writing, and lists without secrets', async () => {
  handler = (_req, res) =>
    res.end('{"data":{"user":"alice","role":"admin","sets":["v2-read"]}}');
  expect(
    (
      await run([
        'configure',
        '--profile',
        'test',
        '--non-interactive',
        '--output',
        'yaml',
      ])
    ).code,
  ).toBe(0);
  const saved = await readFile(join(dir, 'credentials'), 'utf8');
  handler = (_req, res) => {
    res.statusCode = 401;
    res.end('{"error":{"code":"E_UNAUTHENTICATED","message":"Invalid key"}}');
  };
  expect(
    (
      await run(['configure', '--profile', 'test', '--non-interactive'], {
        ARCPANEL_SECRET_KEY: 'wrong',
      })
    ).code,
  ).toBe(3);
  expect(await readFile(join(dir, 'credentials'), 'utf8')).toBe(saved);
  const list = await run(['configure', 'list']);
  expect(list.code).toBe(0);
  expect(list.out).not.toMatch(/fake-id|fake-secret/);
});
it('generates completions and version information without a profile', async () => {
  for (const shell of ['bash', 'zsh', 'fish', 'powershell']) {
    const result = await run(['completion', shell]);
    expect(result.code, result.err).toBe(0);
    expect(result.out).toContain('users');
  }
  const version = await run(['--version']);
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  const generated = JSON.parse(
    await readFile('src/generated/version.json', 'utf8'),
  );
  expect(version.out).toContain(
    `${pkg.version} (SDK ${generated.sdkVersion}; document ${generated.document})`,
  );
});
it('uploads folders with relative paths, resumes chunks and keeps every request correlated', async () => {
  const folder = join(dir, 'upload-folder');
  await (
    await import('node:fs/promises')
  ).mkdir(join(folder, 'nested'), { recursive: true });
  await writeFile(join(folder, 'nested', 'site.txt'), 'hello');
  const before = requests.length;
  handler = (req, res) => {
    if (req.method === 'POST' && req.url!.endsWith('/uploads'))
      res.end(
        JSON.stringify({
          data: { token: 'madeup', chunk_size: 3, chunks: 2, received: [0] },
        }),
      );
    else if (req.method === 'PUT') res.end('{"data":{"received":true}}');
    else
      res.end('{"data":{"name":"site.txt","path":"nested/site.txt","size":5}}');
  };
  const result = await run(['files', 'upload', 'alice', folder]);
  expect(result.code, result.err).toBe(0);
  const calls = requests.slice(before);
  expect(JSON.parse(calls[0].body).relative_path).toBe('nested/site.txt');
  expect(
    calls.filter((r) => r.url.match(/\/uploads\/madeup\/\d+$/)),
  ).toHaveLength(1);
  expect(calls.find((r) => r.url.endsWith('/madeup/1'))?.body).toBe('lo');
  expect(new Set(calls.map((r) => r.id)).size).toBe(calls.length);
});
it('reports failed and timed-out waits and remote downloads as exit 9', async () => {
  const task = {
    id: 'task1',
    kind: 'test',
    status: 'queued',
    exit_code: null,
    error: null,
    started_at: null,
    finished_at: null,
    queued_at: null,
    log: '',
    args: null,
    resource: null,
  };
  handler = (req, res) => {
    if (req.url!.endsWith('/tasks/task1'))
      res.end(
        JSON.stringify({
          data: {
            ...task,
            status: 'failed',
            error: 'Failure',
            log: 'last log line',
            exit_code: 1,
          },
        }),
      );
    else {
      res.statusCode = 202;
      res.setHeader('Location', '/api/v2/tasks/task1');
      res.end(JSON.stringify({ data: task }));
    }
  };
  const failed = await run(['tasks', 'wait', 'task1', '--output', 'text']);
  expect(failed.code, failed.err).toBe(9);
  expect(failed.err).toContain('last log line');
  const remote = await run(['backups', 'download', 'alice', 'archive']);
  expect(remote.code, remote.err).toBe(9);
  expect(remote.err).toContain('--wait');
  handler = (_req, res) => res.end(JSON.stringify({ data: task }));
  expect(
    (await run(['tasks', 'wait', 'task1', '--timeout', '0.01'])).code,
  ).toBe(9);
});
it('keeps transport --debug separate from the server debug setting', async () => {
  handler = (_req, res) => res.end('{"data":{"updated":true}}');
  const before = requests.length;
  const result = await run([
    'server',
    'update-settings',
    'server',
    '--debug',
    '--input-json',
    '{"debug":false}',
    '--dry-run',
  ]);
  expect(result.code, result.err).toBe(0);
  expect(JSON.parse(requests[before].body).debug).toBe(false);
  expect(JSON.parse(result.err.trim()).route).toBe('/system/settings/{tab}');
});
it('honors --no-retry while waiting for a rate-limited task', async () => {
  handler = (_req, res) => {
    res.statusCode = 429;
    res.setHeader('Retry-After', '0');
    res.end('{"error":{"code":"E_RATE_LIMIT","message":"Wait later"}}');
  };
  const before = requests.length;
  const result = await run([
    'tasks',
    'wait',
    'task1',
    '--no-retry',
    '--timeout',
    '0.1',
  ]);
  expect(result.code, result.err).toBe(7);
  expect(requests).toHaveLength(before + 1);
});
it('waits for a remote backup and downloads its binary response', async () => {
  let downloads = 0;
  const task = {
    id: 'remote1',
    kind: 'download',
    status: 'queued',
    exit_code: null,
    error: null,
    started_at: null,
    finished_at: null,
    queued_at: null,
    log: '',
    args: null,
    resource: null,
  };
  handler = (req, res) => {
    if (req.url!.endsWith('/tasks/remote1'))
      res.end(
        JSON.stringify({
          data: { ...task, status: 'succeeded', exit_code: 0 },
        }),
      );
    else if (++downloads === 1) {
      res.statusCode = 202;
      res.setHeader('Location', '/api/v2/tasks/remote1');
      res.end(JSON.stringify({ data: task }));
    } else {
      res.setHeader('Content-Type', 'application/gzip');
      res.end('remote-bytes');
    }
  };
  const path = join(dir, 'remote.gz');
  const result = await run([
    'backups',
    'download',
    'alice',
    'remote',
    '--wait',
    '--out',
    path,
  ]);
  expect(result.code, result.err).toBe(0);
  expect(await readFile(path, 'utf8')).toBe('remote-bytes');
});
it('prints web domain log lines as text by default and JSON on request (E37)', async () => {
  handler = (_req, res) =>
    res.end(
      JSON.stringify({
        data: { lines: ['[error] one', '[error] two'] },
        meta: { type: 'error', lines: 50 },
      }),
    );
  const before = requests.length;
  const text = await run([
    'web-domains',
    'get-logs',
    'alice',
    'example.com',
    '--lines',
    '50',
  ]);
  expect(text.code, text.err).toBe(0);
  expect(text.out).toBe('[error] one\n[error] two\n');
  expect(requests[before].url).toBe(
    '/api/v2/users/alice/web-domains/example.com/logs?lines=50',
  );
  const json = await run([
    'web-domains',
    'get-logs',
    'alice',
    'example.com',
    '--type',
    'access',
    '--output',
    'json',
  ]);
  expect(json.code, json.err).toBe(0);
  expect(JSON.parse(json.out).meta.type).toBe('error');
  expect(requests.at(-1)!.url).toContain('type=access');
  const wrong = await run([
    'web-domains',
    'get-logs',
    'alice',
    'example.com',
    '--type',
    'debug',
  ]);
  expect(wrong.code).toBe(2);
});
it('prints service and app process log lines as text by default (E43, E42)', async () => {
  handler = (_req, res) =>
    res.end(
      JSON.stringify({ data: { service: 'nginx', lines: ['one', 'two'] } }),
    );
  const before = requests.length;
  const service = await run([
    'server',
    'get-service-logs',
    'nginx',
    '--lines',
    '2',
  ]);
  expect(service.code, service.err).toBe(0);
  expect(service.out).toBe('one\ntwo\n');
  expect(requests[before].url).toBe(
    '/api/v2/system/services/nginx/logs?lines=2',
  );
  handler = (_req, res) =>
    res.end(
      JSON.stringify({
        data: { lines: ['started'] },
        meta: { stream: 'task', next: null },
      }),
    );
  const app = await run([
    'app-processes',
    'get-logs',
    'alice',
    'example.com',
    'worker',
    '--stream',
    'task',
  ]);
  expect(app.code, app.err).toBe(0);
  expect(app.out).toBe('started\n');
  expect(requests.at(-1)!.url).toBe(
    '/api/v2/users/alice/app-processes/example.com/worker/logs?stream=task',
  );
});
