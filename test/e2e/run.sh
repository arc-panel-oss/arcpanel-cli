#!/bin/bash
set -euo pipefail
[[ ${WSL_DISTRO_NAME:-} == arcpanel-test ]] || exit 1
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
trap 'bash test/e2e/teardown.sh' EXIT
bash test/e2e/setup.sh
node --env-file=test/e2e/.env.e2e node_modules/vitest/vitest.mjs run test/e2e
