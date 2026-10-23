# Changelog

## 0.5.0 — unreleased

- Add the app processes of the panel (E42, panel 2.1.3 or later):
  `arc app-processes list|create|get|update|delete|get-env|set-env|get-logs|reload|restart|start|stop|start-task|get-task|get-presets`.
  `get-logs` prints the log lines as text by default (`--stream process|task`,
  `--lines`, `--after`); `delete`, `restart` and `stop` ask for confirmation.
  A table of app processes shows `domain`, `name`, `kind`, `state`, `port` and
  `restarts`.
- Add the malware scan of the panel (E25, panel 2.1.3 or later) as the
  `malware` resource: `arc malware get-summary`, `list-scans`, `start-scan`,
  `list-findings`, `ignore-finding`, `quarantine-finding`, `list-ignores`,
  `delete-ignore`, `list-quarantine`, `delete-quarantine` and
  `restore-quarantine`. Quarantining a finding moves a file out of the site, so
  it asks for confirmation like the deletes and the restore.
- Add the server-wide lists of E43 (panel 2.2.0 or later):
  `arc web-domains list-all`, `databases list-all`, `cron list-all-jobs`,
  `node-apps list-all` and `backups list-all`, with `--user`, `--updated-since`, `--limit` and
  `--offset`; their tables lead with `user`. Add `arc requests get` for the
  request journal and `arc server get-service-logs`, which prints the journal
  lines of a service as text by default.
- Access keys show and take `allowed_ips` and `expires_at`
  (`arc access-keys create --allowed-ips … --expires-at …`); a table of keys
  shows `expires_at`. `whoami` shows `server_id`. `arc ports set-public` takes
  `--rule`. Packages show and take `app_processes`. The server settings take
  `--webmail-port`, `--webmail-link` and `--db-admin-port` (E46, panel 2.2.1
  or later). Cron jobs, backups and Node.js apps carry `user`, so their tables
  show it.
- Generated action names drop a plural noun ending in `-sses` (`processes`), as
  they already did for other plurals.
- Use SDK 0.6.1 (panel release tag `v2.2.3`, 307 operations). The new commands
  answer `404` on a panel without them.

## 0.4.0 — unreleased

- Add the PHP Manager of the panel (E41): `arc server list-php-versions`,
  `get-php-version`, `install-php-version`, `remove-php-version`,
  `list-php-extensions`, `set-php-extension`, `remove-php-extension`,
  `get-php-ini`, `replace-php-ini`, `update-php-ini-values`,
  `list-php-ini-backups`, `restore-php-ini-backup` and the PHP-FPM profile
  commands `list-php-profiles`, `create-php-profile`, `get-php-profile`,
  `update-php-profile`, `delete-php-profile`. Tables of versions, extensions
  and profiles show the columns an administrator looks for first.
- Add `arc web-domains get-php` and `arc web-domains set-php`: the PHP version
  and PHP-FPM profile of a web domain, within its package.
- Packages show and take `php` (`versions`, `profiles`, `default_profile`).
- Fix fields named `version` that the root program took for its own
  `--version` and answered with the CLI version instead of running the command:
  they are now `--body-version` (`docker-apps create`, `docker-apps start-task`,
  `node-apps create`, `node-apps update`, `secrets rollback`,
  `web-domains set-php`) and `--query-version` (`docker-catalog get-app`), like
  `--body-profile`.
- Use SDK 0.4.0 (panel document commit `9045173` of `develop`, 274 operations).
  The new commands need a panel with E41.

## 0.3.0 — unreleased

- Add the `secrets` resource for the secret store of the panel (E38):
  `arc secrets list|create|get|update|delete|rollback|put-value`. A table of
  secrets shows `name`, `version`, `used_by_count` and `updated_at`; no answer
  carries a value. Pass values with `--input-json file://…`, not on the
  command line, so they stay out of the shell history.
- Use SDK 0.3.0 (panel document tag `v2.0.0-alpha.1`, the first pinned to a
  tag).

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
