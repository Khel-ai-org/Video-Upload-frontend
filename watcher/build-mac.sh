#!/bin/sh
# Builds the resources/mac/cricket-watcher folder for this Mac's architecture. Needs python3.
set -eu
cd "$(dirname "$0")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
"${PYTHON:-python3}" -m venv "$work/venv"
"$work/venv/bin/pip" install --quiet pyinstaller
"$work/venv/bin/pyinstaller" --onedir --noconfirm --log-level WARN --name cricket-watcher \
  --workpath "$work/build" --specpath "$work" --distpath ../resources/mac watcher.py
file ../resources/mac/cricket-watcher/cricket-watcher
