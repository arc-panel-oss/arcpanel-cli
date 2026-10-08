#!/bin/bash
# Exactly the same workflow runs with each configured profile.
set -euo pipefail
[[ ${WSL_DISTRO_NAME:-} == arcpanel-test && ${ARCPANEL_E2E_PREFIX:-} =~ ^arccli[0-9]+$ ]] || exit 1
profile=$1
[[ $profile == admin || $profile == reseller ]] || exit 1
user="${ARCPANEL_E2E_PREFIX}run${profile}"
domain="$user.example.test"
dir=$(mktemp -d)
queue_pid=''
arc() { node bin/arc.js --profile "$profile" --output json "$@"; }
cleanup() { [[ -z $queue_pid ]] || kill "$queue_pid" 2>/dev/null || true; arc users delete "$user" --yes >/dev/null 2>&1 || true; rm -rf "$dir"; }
trap cleanup EXIT
export E36_USER="$user" E36_PACKAGE="${ARCPANEL_E2E_PREFIX}-basic" E36_TEMP="$dir"
node -e 'require("fs").writeFileSync(process.env.E36_TEMP+"/user.json",JSON.stringify({username:process.env.E36_USER,password:"SyntheticE36Password123",email:"test@example.invalid",name:"CLI E2E",package:process.env.E36_PACKAGE}))'
arc users create --input-json "file://$dir/user.json" --dry-run | jq -e '.data.dry_run == true' >/dev/null
arc users create --input-json "file://$dir/user.json" >/dev/null
arc web-domains create "$user" --domain "$domain" --no-dns --no-mail >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$domain" -keyout "$dir/key.pem" -out "$dir/cert.pem" >/dev/null 2>&1
node -e 'const f=require("fs"),d=process.env.E36_TEMP;f.writeFileSync(d+"/ssl.json",JSON.stringify({certificate:f.readFileSync(d+"/cert.pem","utf8"),key:f.readFileSync(d+"/key.pem","utf8"),force:true}))'
arc web-domains set-ssl "$user" "$domain" --input-json "file://$dir/ssl.json" >/dev/null
arc web-domains get "$user" "$domain" | jq -e '.data.ssl.enabled == true' >/dev/null
printf 'E36 site upload\n' > "$dir/index.html"
tar -czf "$dir/site.tar.gz" -C "$dir" index.html
folder="web/$domain/public_html"
arc files upload "$user" "$dir/site.tar.gz" --path "$folder" >/dev/null
arc files extract-archive "$user" --path "$folder/site.tar.gz" --destination "$folder/site" >/dev/null
arc files read "$user" --path "$folder/site/index.html" | jq -e '.data.content == "E36 site upload\n"' >/dev/null
(while true; do /usr/local/arcpanel/bin/v-update-sys-queue backup >/dev/null 2>&1; sleep 1; done) &
queue_pid=$!
arc backups create "$user" --wait --timeout 600 | jq -e '.data.status == "succeeded"' >/dev/null
echo "Success metric passed for $profile."
