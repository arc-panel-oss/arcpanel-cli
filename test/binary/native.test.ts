import { resolve } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:https';
import { createHash } from 'node:crypto';
import { it, expect } from 'vitest';
it('builds a native SEA executable that runs without external node_modules', async () => {
  execFileSync(
    process.execPath,
    ['node_modules/tsx/dist/cli.mjs', 'scripts/build-binaries.ts'],
    { stdio: 'pipe' },
  );
  const name = `arc-${process.platform}-${process.arch}${process.platform === 'win32' ? '.exe' : ''}`;
  const binary = resolve(`artifacts/${name}`);
  const output = execFileSync(binary, ['--version'], {
    encoding: 'utf8',
    cwd: process.env.TEMP ?? '/tmp',
  });
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const generated = JSON.parse(
    readFileSync('src/generated/version.json', 'utf8'),
  );
  expect(output).toContain(
    `${pkg.version} (SDK ${generated.sdkVersion}; document ${generated.document})`,
  );
  const checksum = createHash('sha256')
    .update(readFileSync(binary))
    .digest('hex');
  expect(readFileSync('artifacts/SHA256SUMS', 'utf8')).toContain(
    `${checksum}  ${name}`,
  );
  const dir = mkdtempSync(join(tmpdir(), 'arc-sea-'));
  execFileSync(
    process.platform === 'win32'
      ? 'C:/Program Files/Git/usr/bin/openssl.exe'
      : 'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost',
      '-keyout',
      join(dir, 'key.pem'),
      '-out',
      join(dir, 'cert.pem'),
    ],
    { stdio: 'ignore' },
  );
  const server = createServer(
    {
      key: readFileSync(join(dir, 'key.pem')),
      cert: readFileSync(join(dir, 'cert.pem')),
    },
    (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('ArcPanel-Version', '2.0.0');
      res.end('{"data":{"user":"sea-test","role":"admin","sets":["v2-read"]}}');
    },
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await new Promise<{
      code: number | null;
      out: string;
      err: string;
    }>((resolve) => {
      const child = spawn(
        binary,
        ['whoami', '--output', 'json', '--ca-bundle', join(dir, 'cert.pem')],
        {
          cwd: dir,
          env: {
            ...process.env,
            ARCPANEL_CONFIG_FILE: join(dir, 'config'),
            ARCPANEL_SHARED_CREDENTIALS_FILE: join(dir, 'credentials'),
            ARCPANEL_ENDPOINT: `https://localhost:${(server.address() as any).port}`,
            ARCPANEL_ACCESS_KEY_ID: 'synthetic-id',
            ARCPANEL_SECRET_KEY: 'synthetic-secret',
          },
          stdio: 'pipe',
        },
      );
      let out = '',
        err = '';
      child.stdout.on('data', (c) => (out += c));
      child.stderr.on('data', (c) => (err += c));
      child.stdin.end();
      child.on('close', (code) => resolve({ code, out, err }));
    });
    expect(response.code, response.err).toBe(0);
    expect(JSON.parse(response.out).data.user).toBe('sea-test');
    expect(response.err).toBe('');
  } finally {
    server.closeAllConnections();
    server.close();
  }
}, 60000);
