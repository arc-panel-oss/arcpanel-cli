# Changelog

## 0.2.0 — unreleased

- Add `arc commands [--resource NAME]`: every command with its operation,
  positional arguments, flags and whether it takes `--dry-run`, asks for
  confirmation or may be queued, plus the global flags; for agents and the
  checks of the E37 agent skills.
- Add `arc web-domains get-logs <user> <domain> [--type error|access]
[--lines N]`, printing the log lines as text by default.
- Strip control characters from log lines in table and text output.
- Use SDK 0.2.0 (panel document `476a45c`).

## 0.1.0 — unreleased

- Add profiles, per-profile TLS trust and `whoami`.
- Generate commands for all 247 API v2 operations from SDK metadata and types.
- Add JSON, YAML, table and text output, JMESPath and column selection.
- Add confirmation, dry run, retries, request ids and task waiting.
- Add resumable uploads, streamed downloads, completions and Node.js SEA builds.
