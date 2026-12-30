#!/bin/sh
# Builds the watcher for this machine into resources/mac or resources/linux. Needs python3.
set -eu
cd "$(dirname "$0")"
case "$(uname -s)" in Darwin) out=../resources/mac ;; *) out=../resources/linux ;; esac
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
"${PYTHON:-python3}" -m venv "$work/venv"
"$work/venv/bin/pip" install --quiet pyinstaller
"$work/venv/bin/pyinstaller" --onedir --noconfirm --log-level WARN --name cricket-watcher \
  --workpath "$work/build" --specpath "$work" --distpath "$out" watcher.py
file "$out/cricket-watcher/cricket-watcher"
