# ArcPanel CLI

`arc` (alias `arcpanel`) operates ArcPanel through REST API v2. Requires Node.js
22+ and ArcPanel 2.0+. Version 0.4.0 is unreleased.

## Install

After the first release:

```bash
npm install -g @arcpanel/cli
arc --version
```

Standalone binaries for Linux x64/arm64, macOS x64/arm64 and Windows x64 are
built with Node.js 24 SEA. Verify the release's `SHA256SUMS` before running one.
The binaries are unsigned; macOS uses an ad-hoc signature, not notarisation.
If macOS quarantines a downloaded binary, use `xattr -d com.apple.quarantine
./arc-darwin-arm64` after verification. Windows may require **More info → Run
anyway**. Prefer npm if unsigned binaries are not acceptable on your machine.

## Configure

```bash
arc configure --profile staging
arc configure list
arc whoami --profile staging
```

Configuration lives in `~/.arcpanel/config` and credentials in
`~/.arcpanel/credentials`. Both use INI and mode 0600 on Unix. Named config
sections use `[profile staging]`; credential sections use `[staging]`. Secret
input is hidden and the secret key has no command-line flag.

For a self-signed panel, configure shows the certificate's subject, issuer,
validity and SHA-256 fingerprint. Trusting it saves a per-profile CA bundle in
`~/.arcpanel/certs/`. Verify the fingerprint through a trusted channel. A refused
certificate leaves the profile unchanged. `--ca-bundle PATH` supplies a CA;
`--insecure` is per call, warns every time and is never saved.

For CI, set `ARCPANEL_ENDPOINT`, `ARCPANEL_ACCESS_KEY_ID` and
`ARCPANEL_SECRET_KEY` through your CI secret store, then run
`arc configure --profile ci --non-interactive --ca-bundle /path/panel.pem`.
Flags override environment values, which override the selected profile. Profile
selection is `--profile`, `ARCPANEL_PROFILE`, then `default`. Other variables:
`ARCPANEL_CA_BUNDLE`, `ARCPANEL_OUTPUT`, `ARCPANEL_INSECURE=1`,
`ARCPANEL_CONFIG_FILE`, `ARCPANEL_SHARED_CREDENTIALS_FILE`.

## Commands

```bash
arc users list --profile staging --output json --query 'data[].username'
arc web-domains get alice example.com --output table
arc users create --input-json file://user.json --dry-run
arc web-domains delete alice example.com --yes
arc backups create alice --wait --timeout 600
arc tasks wait TASK_ID
arc files upload alice ./site --path web/example.com/public_html
arc files download alice --paths web/example.com/public_html --out site.zip
arc databases dump alice alice_db --out database.sql.gz
arc web-domains get-logs alice example.com --type access --lines 100
arc commands --resource web-domains --output json
arc completion bash
```

Use `arc <resource> <action> --help` for the operation id, HTTP method/path,
positionals and flags. `arc commands [--resource NAME]` lists every command
with its operation, positionals, flags and whether it takes `--dry-run`, asks
for confirmation or may be queued, plus the global flags; `--output json` gives
the full list for scripts and agents. Commands cover every SDK operation; `whoami` replaces
`getMe`, and `files upload` replaces the four low-level chunk operations.
Resources follow API tags, including `server`, `node`, `node-apps` and `stats`.

Path parameters are positional. Query and body fields use kebab-case flags;
repeat array flags, use `--field`/`--no-field` for booleans, and use `--input-json`
for nested objects. JSON input accepts a string, `file://path` or `-` for stdin.
Explicit field flags override JSON fields. A field colliding with a global flag
uses `--body-<field>` (currently the server setting `--body-debug`).

Default output is a table on a terminal and JSON otherwise; the profile and
`--output` override it. JSON preserves the API envelope. `--query` applies
JMESPath before rendering; `--columns a,b` selects table/text fields. Text uses
tabs without headers. Progress, warnings and errors use stderr.

Changes support `--dry-run` when shown in help. Destructive operations require
confirmation, or `--yes` when piped. Dry run never asks. Uploads use four chunk
workers and resume received chunks when repeated with the same file identity.
Folder uploads preserve relative paths and refuse symbolic links. Overwriting
uploads also requires confirmation. Downloads use `--out` or redirected stdout;
queued remote backups require `--wait` to download bytes.

429 responses retry up to three times following `Retry-After`; `--no-retry`
disables request retries. Every HTTP attempt, poll and chunk receives a unique
`arc-<8 hex>-<n>` request id. `--debug` logs only method, route template, status,
elapsed time and request id, never concrete path/query values or bodies.

## Exit codes

| Code | Meaning                                                  |
| ---- | -------------------------------------------------------- |
| 0    | Success                                                  |
| 1    | Internal CLI error                                       |
| 2    | Usage or confirmation required                           |
| 3    | Authentication/API disabled                              |
| 4    | Forbidden                                                |
| 5    | Not found/expired resource                               |
| 6    | Rejected request/validation                              |
| 7    | Rate limit                                               |
| 8    | Network, TLS, server or request timeout                  |
| 9    | Failed/timed-out task, or queued binary without `--wait` |
| 130  | Interrupted                                              |

With JSON output, stderr errors contain `code`, `message`, `requestId`, `status`
and the extra error fields supplied by the API.

## Development

```bash
npm ci
npm run generate
npm test
npm run typecheck
npm run lint
npm run test:binary # Node.js 24, native target
```

The CLI does not copy OpenAPI. It generates its committed manifest from the
SDK's operation table and public TypeScript types. Until E35 is published, the
lockfile resolves `@arcpanel/sdk` from `vendor/arcpanel-sdk-0.4.0-8ebbc84.tgz`,
packed from SDK commit `8ebbc84`. The package declares `~0.4.0`; npm packaging
does not include the vendor archive. Replace this local resolution with npm
before release. SDK document: commit `904517373ffbe1c0b6290c7303900b2386bfdced`
of the panel's `develop` (E41, no tag yet).

CLI tests run the bundle against Prism and an HTTP fixture server. Prism reads
the sibling SDK's pinned document, or `ARCPANEL_TEST_OPENAPI`; it is never used
at runtime. E2E is opt-in and restricted to `arcpanel-test`: see
[test/e2e/README.md](test/e2e/README.md).

Release preparation and rollback: see [RELEASING.md](RELEASING.md).
Design: [E36 spec](https://github.com/arc-panel-oss/docs/blob/main/features/specs/2026-10-08-006-e36-arc-cli-design.md).
