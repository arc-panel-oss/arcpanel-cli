import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  resolveProfile,
  saveProfile,
  listProfiles,
} from '../../src/config/profiles.js';

describe('profile configuration', () => {
  it('resolves flag > environment > selected profile and lists without credentials', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arc-profiles-'));
    const env = {
      ARCPANEL_CONFIG_FILE: join(dir, 'config'),
      ARCPANEL_SHARED_CREDENTIALS_FILE: join(dir, 'credentials'),
    };
    await saveProfile(
      'work',
      {
        endpoint: 'https://work.example:8083',
        accessKeyId: 'fake-id',
        secretKey: 'fake-secret',
        output: 'yaml',
      },
      env,
    );
    const config = await resolveProfile(
      { endpoint: 'https://flag.example', profile: 'work' },
      { ...env, ARCPANEL_ENDPOINT: 'https://env.example' },
    );
    expect(config).toMatchObject({
      endpoint: 'https://flag.example',
      accessKeyId: 'fake-id',
      output: 'yaml',
    });
    expect(
      await resolveProfile(
        {},
        { ...env, ARCPANEL_PROFILE: 'work', ARCPANEL_SECRET_KEY: 'env-secret' },
      ),
    ).toMatchObject({ secretKey: 'env-secret' });
    const list = await listProfiles(env);
    expect(JSON.stringify(list)).not.toContain('fake-id');
    expect(JSON.stringify(list)).not.toContain('fake-secret');
    expect(list).toEqual([
      {
        name: 'work',
        endpoint: 'https://work.example:8083',
        output: 'yaml',
        credentials: true,
        ca_bundle: null,
      },
    ]);
    if (process.platform !== 'win32')
      expect(
        (await stat(env.ARCPANEL_SHARED_CREDENTIALS_FILE)).mode & 0o777,
      ).toBe(0o600);
    expect(await readFile(env.ARCPANEL_CONFIG_FILE, 'utf8')).toContain(
      '[profile work]',
    );
    await writeFile(
      env.ARCPANEL_CONFIG_FILE,
      '[profile work]\nendpoint = https://work.example:8083\nsecret_key = misplaced-private-value\n',
    );
    expect(JSON.stringify(await listProfiles(env))).not.toContain(
      'misplaced-private-value',
    );
  });
  it('refuses persisted insecure and unsafe profile names before writing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arc-profiles-'));
    const env = {
      ARCPANEL_CONFIG_FILE: join(dir, 'config'),
      ARCPANEL_SHARED_CREDENTIALS_FILE: join(dir, 'credentials'),
    };
    await writeFile(
      env.ARCPANEL_CONFIG_FILE,
      '[default]\nendpoint = https://example.com\ninsecure = true\n',
    );
    await expect(resolveProfile({}, env)).rejects.toThrow(/insecure/i);
    await expect(
      saveProfile(
        '../escape',
        {
          endpoint: 'https://example.com',
          accessKeyId: 'id',
          secretKey: 'secret',
        },
        env,
      ),
    ).rejects.toThrow(/profile/i);
  });
});
