#!/usr/bin/env bash
# Installs (or reinstalls) the two user LaunchAgents. Safe to rerun after every update.
# Env: NODE=/path/to/node (optional), SKIP_NPM=1 to keep node_modules as they are (development Mac).
set -euo pipefail

PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AGENTS="$HOME/Library/LaunchAgents"
LABELS=(nl.surfarchive.tick nl.surfarchive.web)

if [[ -n "${NODE:-}" ]]; then
  :
elif [[ -x /opt/homebrew/opt/node@24/bin/node ]]; then
  NODE=/opt/homebrew/opt/node@24/bin/node
elif command -v node >/dev/null; then
  NODE="$(command -v node)"
else
  echo "error: no node found; install Node 24 (brew install node@24) or set NODE=/path/to/node" >&2
  exit 1
fi
NODE="$(cd "$(dirname "$NODE")" && pwd)/$(basename "$NODE")"
major="$("$NODE" -p 'process.versions.node.split(".")[0]')"
if [[ "$major" != 24 ]]; then
  echo "error: $NODE is Node $("$NODE" --version); Node 24 is required (set NODE=/path/to/node24)" >&2
  exit 1
fi
NPM="$(dirname "$NODE")/npm"
echo "node: $NODE ($("$NODE" --version))"

cd "$PROJECT"
if [[ "${SKIP_NPM:-}" != 1 ]]; then
  PATH="$(dirname "$NODE"):$PATH" "$NPM" ci --omit=dev
fi
mkdir -p logs "$AGENTS"

# Refuse to install with an invalid config (the error names the field).
"$NODE" --disable-warning=ExperimentalWarning src/cli.ts slots >/dev/null

for label in "${LABELS[@]}"; do
  plist="$AGENTS/$label.plist"
  sed -e "s|@NODE@|$NODE|g" -e "s|@PROJECT@|$PROJECT|g" "deploy/launchd/$label.plist.template" > "$plist"
  plutil -lint -s "$plist"
  launchctl bootout "gui/$UID/$label" 2>/dev/null || true
  # bootout returns before a running job has fully stopped; bootstrap fails with
  # "5: Input/output error" until it has, so wait for the old job to be gone.
  for _ in {1..20}; do
    launchctl print "gui/$UID/$label" >/dev/null 2>&1 || break
    sleep 0.5
  done
  launchctl bootstrap "gui/$UID" "$plist"
  echo "loaded $label"
done
port="$(sed -n '/^\[web\]/,/^\[/s/^port *= *\([0-9]*\).*/\1/p' config.toml | head -1)"
echo "web: http://$(scutil --get LocalHostName 2>/dev/null || hostname).local:${port:-8787}  (logs in $PROJECT/logs)"
