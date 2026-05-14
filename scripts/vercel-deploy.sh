#!/usr/bin/env bash
# Deploy this static site to one of two separate Vercel projects (same codebase, two URLs).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SCOPE="kabelos-projects-0966b8f6"
ORIGINAL_PROJECT="nebula-hideout-7x2q"
PIOUS_PROJECT="piouspleasueres"

usage() {
  echo "Usage: $0 {original|pious} [link]" >&2
  echo "  (zine = same as pious)" >&2
  echo "" >&2
  echo "  default: deploy only (uses .vercel in this repo — fast)" >&2
  echo "  add link: re-link to that Vercel project, then deploy (first time or switch)" >&2
  echo "" >&2
  echo "  original  → https://kingshabazz.vercel.app" >&2
  echo "  pious     → https://piouspleasueres.vercel.app" >&2
  exit 1
}

# Prefer global vercel when present so you skip npx install work.
vc() {
  if command -v vercel >/dev/null 2>&1; then vercel "$@"; else npx --yes vercel@latest "$@"; fi
}

case "${1:-}" in
  original)
    if [[ "${2:-}" == "link" ]]; then
      vc link --yes --project "${ORIGINAL_PROJECT}" --scope "${SCOPE}"
    fi
    vc deploy --prod --yes --scope "${SCOPE}"
    echo "Live: https://kingshabazz.vercel.app"
    ;;
  pious|zine)
    if [[ "${2:-}" == "link" ]]; then
      vc link --yes --project "${PIOUS_PROJECT}" --scope "${SCOPE}"
    fi
    vc deploy --prod --yes --scope "${SCOPE}"
    echo "Live: https://piouspleasueres.vercel.app"
    ;;
  *)
    usage
    ;;
esac
