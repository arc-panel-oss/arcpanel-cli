import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const pkg = JSON.parse(readFileSync('package.json'));
const lock = JSON.parse(readFileSync('package-lock.json'));
const sdk = JSON.parse(readFileSync('node_modules/@arcpanel/sdk/package.json'));
if (
  !lock.packages['node_modules/@arcpanel/sdk'].resolved.startsWith(
    'https://registry.npmjs.org/',
  )
)
  throw new Error(
    'Publish E35 and resolve the SDK dependency from npm before releasing',
  );
if (!/^v\d/.test(sdk.arcpanel.document))
  throw new Error('SDK must pin a panel release tag before publishing the CLI');
execFileSync('git', ['rev-parse', '--verify', `refs/tags/v${pkg.version}`]);
