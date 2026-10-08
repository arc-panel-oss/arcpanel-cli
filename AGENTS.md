# Working in arcpanel-cli

Follow the workspace `../AGENTS.md`. Work on `develop`; do not push or publish
without a new request from a PM or PL. Read the approved
[E36 spec](https://github.com/arc-panel-oss/docs/blob/main/features/specs/2026-10-08-006-e36-arc-cli-design.md)
and [CLI conventions](https://github.com/arc-panel-oss/docs/blob/main/cli.md).

Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run generate` before
committing. Commit the generated manifest; never edit it by hand. Configuration
and credentials in tests must be temporary and synthetic. Never open `.env*` or
credential files belonging to a user.

The initial lockfile resolves SDK 0.1.0 to an immutable local tarball in `vendor/`
until E35 is published. The package dependency remains `~0.1.0`. Replace this
lockfile resolution with the registry package and verify SDK document provenance
before releasing. Never modify the SDK checkout from this repository.
