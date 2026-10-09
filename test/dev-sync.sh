#!/bin/bash
# Copy the CLI to its isolated test folder, preserving LF and Linux modes.
set -euo pipefail
[[ ${WSL_DISTRO_NAME:-} == arcpanel-test && $(id -u) == 0 ]] || exit 1
src=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
# A copy of this script outside test/ of the checkout would sync its parent
# folder (/ for a copy in /root): refuse anything but the CLI checkout
grep -qs '"name": "@arcpanel/cli"' "$src/package.json" || {
  echo "dev-sync: $src is not the arcpanel-cli checkout" >&2
  exit 1
}
dest=/root/arcpanel-cli-e36
[[ $(realpath -m "$dest") == /root/arcpanel-cli-e36 ]] || exit 1
mkdir -p "$dest"
rsync -rlt --no-owner --no-group --chmod=D700,F600 --exclude '.git/' --exclude 'node_modules/' --exclude 'dist/' --exclude 'artifacts/' --exclude '.env*' --exclude '.state*' --exclude 'panel-ca.pem' "$src/" "$dest/"
find "$dest" -path "$dest/node_modules" -prune -o -path "$dest/vendor" -prune -o -type f -print0 | while IFS= read -r -d '' file; do
  if grep -qI $'\r' "$file"; then sed -i 's/\r$//' "$file"; fi
done
chmod 700 "$dest"/test/dev-sync.sh "$dest"/test/e2e/*.sh
echo 'CLI synced to /root/arcpanel-cli-e36.'
