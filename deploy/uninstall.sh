#!/usr/bin/env bash
# Unloads and removes the LaunchAgents. Data and logs are kept.
set -euo pipefail
for label in nl.surfarchive.tick nl.surfarchive.web; do
  launchctl bootout "gui/$UID/$label" 2>/dev/null || true
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
  echo "removed $label"
done
