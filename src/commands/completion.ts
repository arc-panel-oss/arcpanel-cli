import type { CommandEntry } from '../../scripts/manifest.js';
import { UsageError } from '../errors/exit-codes.js';
export function completion(shell: string, manifest: CommandEntry[]) {
  const resources = [
    ...new Set([
      'configure',
      'whoami',
      'completion',
      ...manifest.filter((c) => !c.replacement).map((c) => c.resource),
    ]),
  ].sort();
  const actions: Record<string, string[]> = {
    configure: ['list'],
    files: ['upload'],
    tasks: ['wait'],
  };
  const flags: Record<string, string[]> = {
    'files/upload': ['--path', '--on-conflict'],
  };
  for (const command of manifest)
    if (!command.replacement) {
      (actions[command.resource] ??= []).push(command.action);
      flags[`${command.resource}/${command.action}`] = command.flags.flatMap(
        (f) =>
          f.type === 'boolean'
            ? [`--${f.flag}`, `--no-${f.flag}`]
            : [`--${f.flag}`],
      );
    }
  const globals =
    '--profile --endpoint --ca-bundle --output --query --columns --dry-run --yes --wait --timeout --no-retry --insecure --debug --out --input-json --help --no-color --non-interactive --access-key-id';
  const cases = (assignment: (values: string) => string) =>
    Object.entries(actions)
      .map(
        ([resource, list]) =>
          `    ${resource}) ${assignment(list.join(' '))};;`,
      )
      .join('\n');
  const flagCases = (assignment: (values: string) => string) =>
    Object.entries(flags)
      .map(
        ([command, list]) => `    ${command}) ${assignment(list.join(' '))};;`,
      )
      .join('\n');
  if (shell === 'bash')
    return `_arc_complete() {
  local candidates="${resources.join(' ')} ${globals}"
  if (( COMP_CWORD == 2 )); then
    case "\u0024{COMP_WORDS[1]}" in
${cases((values) => `candidates="${values} ${globals}"`)}
    esac
  elif (( COMP_CWORD >= 3 )); then
    case "\u0024{COMP_WORDS[1]}/\u0024{COMP_WORDS[2]}" in
${flagCases((values) => `candidates="${values} ${globals}"`)}
    esac
  fi
  COMPREPLY=( $(compgen -W "$candidates" -- "\u0024{COMP_WORDS[COMP_CWORD]}") )
}
complete -F _arc_complete arc arcpanel
`;
  if (shell === 'zsh')
    return `#compdef arc arcpanel
_arc() {
  local -a candidates
  candidates=(${resources.join(' ')} ${globals})
  if (( CURRENT == 3 )); then
    case "$words[2]" in
${cases((values) => `candidates=(${values} ${globals})`)}
    esac
  elif (( CURRENT >= 4 )); then
    case "$words[2]/$words[3]" in
${flagCases((values) => `candidates=(${values} ${globals})`)}
    esac
  fi
  compadd -- \u0024{candidates[@]}
}
compdef _arc arc arcpanel
`;
  if (shell === 'fish')
    return (
      ['arc', 'arcpanel']
        .flatMap((bin) => [
          ...resources.map(
            (r) => `complete -c ${bin} -f -n '__fish_use_subcommand' -a '${r}'`,
          ),
          ...Object.entries(actions).flatMap(([r, list]) =>
            list.map(
              (a) =>
                `complete -c ${bin} -f -n '__fish_seen_subcommand_from ${r}' -a '${a}'`,
            ),
          ),
          ...Object.entries(flags).flatMap(([key, list]) => {
            const [r, a] = key.split('/');
            return list.map(
              (flag) =>
                `complete -c ${bin} -f -n '__fish_seen_subcommand_from ${r}; and __fish_seen_subcommand_from ${a}' -l '${flag.slice(2)}'`,
            );
          }),
          ...globals
            .split(' ')
            .map((flag) => `complete -c ${bin} -l '${flag.slice(2)}'`),
        ])
        .join('\n') + '\n'
    );
  if (shell === 'powershell')
    return `Register-ArgumentCompleter -Native -CommandName arc,arcpanel -ScriptBlock {
  param($wordToComplete, $commandAst, $cursorPosition)
  $resources = @(${resources.map((r) => `'${r}'`).join(',')})
  $globals = '${globals}'.Split(' ')
  $actions = @{${Object.entries(actions)
    .map(([r, list]) => `'${r}'=@(${list.map((a) => `'${a}'`).join(',')})`)
    .join(';')}}
  $flags = @{${Object.entries(flags)
    .filter(([, list]) => list.length)
    .map(([key, list]) => `'${key}'=@(${list.map((f) => `'${f}'`).join(',')})`)
    .join(';')}}
  $words = @($commandAst.CommandElements | ForEach-Object { $_.ToString() })
  $candidates = $resources + $globals
  if ($words.Count -ge 2 -and $actions.ContainsKey($words[1])) { $candidates = $actions[$words[1]] + $globals }
  if ($words.Count -ge 3 -and $wordToComplete.StartsWith('--')) { $candidates = $globals; $key = "$($words[1])/$($words[2])"; if ($flags.ContainsKey($key)) { $candidates += $flags[$key] } }
  $candidates | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }
}
`;
  throw new UsageError('Shell must be bash, zsh, fish or powershell');
}
