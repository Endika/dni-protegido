#!/usr/bin/env bash
# Comma-separated domain, application and presentation logic files a PR must leave without surviving mutants:
# every changed source file plus the source file behind every changed test.
# Prints nothing when the PR touches none.
set -euo pipefail
base="$1"
git diff --name-only --diff-filter=AMRD "$base"...HEAD -- src tests |
  while read -r f; do
    case "$f" in
      src/*.test.ts) f="${f%.test.ts}.ts" ;;
      tests/*.test.ts)
        stem="src/${f#tests/}"
        f="${stem%.test.ts}.ts"
        ;;
    esac
    [ -f "$f" ] && echo "$f"
  done |
  { grep -E '^src/(domain|application|presentation)/.*\.ts$' || true; } |
  { grep -vE '\.d\.ts$|\.test\.ts$' || true; } |
  # Copy, markup and source data are covered by the e2e; the card detection heuristics and the hidden-code reader by the scene and robustness tests.
  { grep -vE '^src/presentation/(i18n|screens|components)/|^src/presentation/utils/sources\.ts$|^src/domain/geometry/(detect-card|data-page)\.ts$|^src/domain/geometry/detect/|^src/domain/hidden-mark/tile\.ts$' || true; } |
  # A module that touches the DOM keeps its pure logic in one of its own, as in the full pass.
  while read -r f; do grep -qE 'document\.|querySelector|addEventListener|window\.' "$f" || echo "$f"; done |
  sort -u | paste -sd, -
