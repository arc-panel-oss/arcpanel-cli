#!/bin/bash
# Provision throw-away keys on the isolated WSL test panel only.
set -euo pipefail
[[ ${WSL_DISTRO_NAME:-} == arcpanel-test && $(id -u) == 0 ]] || exit 1
cd "$(dirname "${BASH_SOURCE[0]}")"
umask 077
[[ ! -f .state.json ]] || { echo 'Existing CLI E2E state; run teardown first.' >&2; exit 1; }
panel=/usr/local/arcpanel
bin=$panel/bin
prefix="arccli$RANDOM"
old_api=$(sed -n "s/^API_SYSTEM='\(.*\)'$/\1/p" "$panel/conf/arcpanel.conf")
old_ips=$(sed -n "s/^API_ALLOWED_IP='\(.*\)'$/\1/p" "$panel/conf/arcpanel.conf")
jq -n --arg prefix "$prefix" --arg api "$old_api" --arg ips "$old_ips" '{prefix:$prefix,api:$api,ips:$ips}' > .state.json
trap 'bash ./teardown.sh >/dev/null 2>&1' ERR
printf '127.0.0.1 panel.arcpanel.test # cli-e36-%s\n' "$prefix" >> /etc/hosts
"$bin/v-change-sys-config-value" API_SYSTEM 2 >/dev/null
"$bin/v-change-sys-config-value" API_ALLOWED_IP allow-all >/dev/null
runuser -u arcpanelweb -- "$panel/php/bin/php" "$panel/web-app/artisan" cache:clear >/dev/null
for suffix in basic reseller; do
  package_file=$(mktemp)
  cp "$panel/data/packages/default.pkg" "$package_file"
  "$bin/v-add-user-package" "$package_file" "$prefix-$suffix" >/dev/null
  rm -f "$package_file"
done
"$bin/v-change-package-tenancy" "$prefix-reseller" USERS 10 >/dev/null
"$bin/v-change-package-tenancy" "$prefix-reseller" RESELLER_PACKAGES '*' >/dev/null
"$bin/v-change-package-tenancy" "$prefix-basic" RESELLER_VISIBLE yes >/dev/null
password="$(openssl rand -hex 16)Aa1"
"$bin/v-add-user" "${prefix}adm" "$password" test@example.invalid "$prefix-basic" 'CLI E2E' >/dev/null
"$bin/v-add-user" "${prefix}res" "$password" test@example.invalid "$prefix-reseller" 'CLI E2E' >/dev/null
"$bin/v-change-user-role" "${prefix}adm" admin >/dev/null
"$bin/v-change-user-role" "${prefix}res" reseller >/dev/null
printf 'ARCPANEL_E2E_ENDPOINT=https://panel.arcpanel.test:8083\nARCPANEL_E2E_PREFIX=%s\n' "$prefix" > .env.e2e
for pair in "ADMIN:${prefix}adm" "RESELLER:${prefix}res"; do
  label=${pair%%:*}; user=${pair#*:}
  key=$("$bin/v-add-access-key" "$user" v2-write cli-e36 json)
  printf 'ARCPANEL_E2E_%s_ACCESS_KEY_ID=%s\n' "$label" "$(jq -r .ACCESS_KEY_ID <<< "$key")" >> .env.e2e
  printf 'ARCPANEL_E2E_%s_SECRET_KEY=%s\n' "$label" "$(jq -r .SECRET_ACCESS_KEY <<< "$key")" >> .env.e2e
done
cp "$panel/ssl/certificate.crt" panel-ca.pem
trap - ERR
echo 'CLI E2E accounts ready; credentials saved privately.'
