import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { inspectTls } from '../../src/commands/configure.js';
it('exposes the fingerprint and PEM of an untrusted certificate and verifies a supplied CA', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'arc-cert-'));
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
  const ca = readFileSync(join(dir, 'cert.pem'));
  const server = createServer({
    key: readFileSync(join(dir, 'key.pem')),
    cert: ca,
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `https://localhost:${(server.address() as any).port}`;
  try {
    const result = await inspectTls(endpoint);
    expect(result.trusted).toBe(false);
    expect(result.certificate?.fingerprint256).toMatch(/^[0-9A-F:]+$/);
    expect(result.pem).toContain('BEGIN CERTIFICATE');
    expect((await inspectTls(endpoint, ca)).trusted).toBe(true);
    await expect(
      inspectTls(endpoint.replace('localhost', '127.0.0.1')),
    ).rejects.toThrow(/hostname/);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
