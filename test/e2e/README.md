# E36 success metric

Only `arcpanel-test` is supported by the automated fixture. It provisions isolated
administrator and reseller keys, creates two profiles in a temporary directory,
and runs the same shell workflow by changing only `--profile`. Each workflow
creates a user/domain, installs a synthetic self-signed domain certificate,
uploads/extracts a site archive and waits for a backup task. A wrong key secret
must exit 3 with `E_UNAUTHENTICATED`. Cleanup restores API settings and removes
temporary accounts, packages and credentials. Never run this setup concurrently
with the SDK E2E fixture; both change the panel's global API settings.

From Windows, sync through `test/dev-sync.sh`, then run on WSL:

```bash
cd /root/arcpanel-cli-e36
npm ci
npm run build
bash test/e2e/run.sh
```

`run.sh` loads its root-only generated environment file directly into Node;
credentials never pass through terminal output. `npm run test:e2e` without
`ARCPANEL_E2E_*` skips the suite. `ARCPANEL_E2E_ENDPOINT` is guarded to the isolated
test panel. The setup and teardown scripts are the only uses of privileged CLI
commands; the metric itself performs panel operations through `arc`.

Before publishing, repeat the workflow manually on a second isolated panel and
record it in the release checklist. This does not authorise production testing.
