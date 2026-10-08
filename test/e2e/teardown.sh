#!/bin/bash
set -euo pipefail
[[ ${WSL_DISTRO_NAME:-} == arcpanel-test && $(id -u) == 0 ]] || exit 1
cd "$(dirname "${BASH_SOURCE[0]}")"
[[ -f .state.json ]] || exit 0
prefix=$(jq -r .prefix .state.json)
[[ $prefix =~ ^arccli[0-9]+$ ]] || exit 1
panel=/usr/local/arcpanel
bin=$panel/bin
for suffix in runadmin runreseller adm res; do "$bin/v-delete-user" "$prefix$suffix" >/dev/null 2>&1 || true; done
for suffix in basic reseller; do
  "$bin/v-delete-user-package" "$prefix-$suffix" >/dev/null 2>&1 || true
  "$bin/v-delete-package-tenancy" "$prefix-$suffix" >/dev/null 2>&1 || true
done
"$bin/v-change-sys-config-value" API_SYSTEM "$(jq -r .api .state.json)" >/dev/null
"$bin/v-change-sys-config-value" API_ALLOWED_IP "$(jq -r .ips .state.json)" >/dev/null
runuser -u arcpanelweb -- "$panel/php/bin/php" "$panel/web-app/artisan" cache:clear >/dev/null
sed -i "/# cli-e36-$prefix$/d" /etc/hosts
rm -f .env.e2e panel-ca.pem .state.json
echo 'CLI E2E accounts removed; API settings restored.'
