import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
const endpoint = process.env.ARCPANEL_E2E_ENDPOINT;
function run(args: string[], env: NodeJS.ProcessEnv, shell = false) {
  return new Promise<{ code: number | null; out: string; err: string }>(
    (resolve) => {
      const child = spawn(
        shell ? 'bash' : process.execPath,
        shell ? args : ['bin/arc.js', ...args],
        { env, stdio: 'pipe' },
      );
      let out = '',
        err = '';
      child.stdout.on('data', (c) => (out += c));
      child.stderr.on('data', (c) => (err += c));
      child.stdin.end();
      child.once('close', (code) => resolve({ code, out, err }));
    },
  );
}
it.skipIf(!endpoint)(
  'runs the E36 success metric with administrator and reseller profiles',
  async () => {
    if (
      process.env.WSL_DISTRO_NAME !== 'arcpanel-test' ||
      endpoint !== 'https://panel.arcpanel.test:8083'
    )
      throw new Error('E2E is restricted to arcpanel-test');
    const dir = await mkdtemp(join(tmpdir(), 'arc-e36-'));
    const env = {
      ...process.env,
      ARCPANEL_CONFIG_FILE: join(dir, 'config'),
      ARCPANEL_SHARED_CREDENTIALS_FILE: join(dir, 'credentials'),
      ARCPANEL_ENDPOINT: endpoint,
      ARCPANEL_CA_BUNDLE: resolve('test/e2e/panel-ca.pem'),
    };
    try {
      for (const [profile, label] of [
        ['admin', 'ADMIN'],
        ['reseller', 'RESELLER'],
      ]) {
        const credentials = {
          ...env,
          ARCPANEL_ACCESS_KEY_ID:
            process.env[`ARCPANEL_E2E_${label}_ACCESS_KEY_ID`],
          ARCPANEL_SECRET_KEY: process.env[`ARCPANEL_E2E_${label}_SECRET_KEY`],
        };
        const config = await run(
          [
            'configure',
            '--profile',
            profile,
            '--non-interactive',
            '--output',
            'json',
          ],
          credentials,
        );
        expect(config.code, config.err).toBe(0);
        const wrong = await run(
          ['whoami', '--profile', profile, '--output', 'json'],
          { ...credentials, ARCPANEL_SECRET_KEY: 'synthetic-wrong-secret' },
        );
        expect(wrong.code).toBe(3);
        expect(JSON.parse(wrong.err).code).toBe('E_UNAUTHENTICATED');
        const result = await run(
          ['test/e2e/success-metric.sh', profile],
          {
            ...env,
            ARCPANEL_ACCESS_KEY_ID: undefined,
            ARCPANEL_SECRET_KEY: undefined,
          },
          true,
        );
        expect(result.code, result.err).toBe(0);
        expect(result.out).toContain(`passed for ${profile}`);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  1320000,
);
