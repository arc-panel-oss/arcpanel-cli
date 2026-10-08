import { build } from 'esbuild';
import { mkdir, writeFile, readFile, copyFile, chmod } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { inject } from 'postject';
if (Number(process.versions.node.split('.')[0]) !== 24)
  throw new Error('SEA binaries must be built with Node.js 24 LTS');
const dir = resolve('artifacts');
await mkdir(dir, { recursive: true });
const bundle = resolve(dir, 'arc.cjs'),
  blob = resolve(dir, 'sea.blob');
await build({
  entryPoints: ['src/main.ts'],
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
});
const config = resolve(dir, 'sea-config.json');
await writeFile(
  config,
  JSON.stringify({
    main: bundle,
    output: blob,
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: false,
  }),
);
execFileSync(process.execPath, ['--experimental-sea-config', config], {
  stdio: 'inherit',
});
const name = `arc-${process.platform}-${process.arch}${process.platform === 'win32' ? '.exe' : ''}`;
const binary = resolve(dir, name);
await copyFile(process.execPath, binary);
await chmod(binary, 0o755);
if (process.platform === 'darwin')
  execFileSync('codesign', ['--remove-signature', binary]);
await inject(binary, 'NODE_SEA_BLOB', await readFile(blob), {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  ...(process.platform === 'darwin' ? { machoSegmentName: 'NODE_SEA' } : {}),
});
if (process.platform === 'darwin')
  execFileSync('codesign', ['--sign', '-', binary]);
const checksum = createHash('sha256')
  .update(await readFile(binary))
  .digest('hex');
await writeFile(resolve(dir, 'SHA256SUMS'), `${checksum}  ${name}\n`);
console.log(`Built ${name}`);
