import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { completion } from '../../src/commands/completion.js';
import manifest from '../../src/generated/commands.json' with { type: 'json' };
it('completes action flags from the manifest in bash', () => {
  const script =
    completion('bash', manifest as any) +
    '\nCOMP_WORDS=(arc users create --em)\nCOMP_CWORD=3\n_arc_complete\nprintf "%s\\n" "${COMPREPLY[@]}"\n';
  const bash =
    process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
  expect(
    execFileSync(bash, [], { input: script, encoding: 'utf8' }).trim(),
  ).toBe('--email');
});
