# Release checklist

- Obtain an explicit PM/PL request to publish this release.
- Publish E35 first, pinned to a panel release tag; replace the lockfile's local
  SDK tarball resolution with `npm install @arcpanel/sdk@~0.2.0`.
- Run `npm run generate`, inspect the manifest diff and commit it.
- Run CI on Node.js 22 and 24, including types, lint, Prism and process tests.
- Run native SEA tests on all five runner targets. Verify checksums and the
  macOS ad-hoc signatures. Windows binaries remain unsigned.
- Run the two-profile success metric on `arcpanel-test` and, by hand, a second
  isolated test panel. Record date, panel version and result in the release
  checklist; never include keys or customer data. The automated E2E guard must
  remain limited to `arcpanel-test`.
- Use Changesets to update version and changelog; merge the release into `main`
  and create the matching `v<version>` tag after review.
- Configure npm trusted publishing for this repository and `release.yml`;
  configure the protected `npm-release` environment. No npm token is stored.
- Dispatch Release from `main`, checking `second_panel_verified` only after the
  manual second-panel check. The workflow requires registry SDK provenance and
  an existing version tag before publishing.
- Verify `npm install -g @arcpanel/cli@<version>`, both aliases, custom CA TLS,
  all attached binaries, and `SHA256SUMS` from outside the checkout.

The CLI changes no server files on installation. To roll back locally, install
the previous version with `npm install -g @arcpanel/cli@<previous-version>` or
restore the previous verified binary. Verify `arc --version` and `arc whoami`.
Do not remove profiles/credentials, rewrite tags or unpublish releases as a
rollback; report defects and publish a reviewed patch.
