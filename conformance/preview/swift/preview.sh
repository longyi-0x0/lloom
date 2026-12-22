#!/bin/sh
set -eu
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cli=../../../apps/cli/cli.cjs
if [ "${1:-}" = "--runner" ]; then
  swiftc Button.swift NativePreview.swift Runner.swift -o "$tmp/preview"
  revision=$(cat Button.swift NativePreview.swift Runner.swift | shasum -a 256 | cut -d ' ' -f 1)
  "$tmp/preview" "$revision"
  exit
fi
node "$cli" preview export './controls.lloom#Button' --root .. > "$tmp/design.json"
swiftc Button.swift NativePreview.swift main.swift -o "$tmp/preview"
if [ "${1:-}" = "--gallery" ]; then
  "$tmp/preview" --gallery < "$tmp/design.json"
else
  revision=$(cat Button.swift NativePreview.swift main.swift | shasum -a 256 | cut -d ' ' -f 1)
  "$tmp/preview" "$revision" < "$tmp/design.json" > "$tmp/evidence.json"
  node "$cli" preview compare './controls.lloom#Button' --root .. --evidence "$tmp/evidence.json" "$@"
fi
