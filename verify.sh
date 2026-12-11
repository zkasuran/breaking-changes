#!/usr/bin/env bash
# SPDX-License-Identifier: LicenseRef-zkasuran-SAND-1.0
# The release gate. Prints ALL GREEN only when every check passed.
#   ./verify.sh                    static checks, tests and build
#   E2E_BASE=<url> ./verify.sh     also drives the site at <url> in Chrome
set -euo pipefail
cd "$(dirname "$0")"

step() { printf '\n== %s\n' "$1"; }

step "type check (strict, no unused, erasable syntax only)"
npx tsc --noEmit -p tsconfig.json

step "unit, property and attack tests"
npx vitest run

step "production build"
npx vite build

step "strict CSP in the built page"
grep -q 'http-equiv="Content-Security-Policy"' dist/index.html
grep -q "default-src 'none'" dist/index.html
grep -q "frame-ancestors 'none'" dist/_headers
if grep -n 'style="' dist/index.html; then echo "inline style attribute in index.html"; exit 1; fi

step "no secrets or home paths in the shipped files"
if grep -rInE '(sk-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|/home/[a-z]+/)' dist netlify/functions shared src README.md 2>/dev/null; then
  echo "found a secret-shaped string or a home path"
  exit 1
fi

step "dependency audit"
npm audit --audit-level=low

if [ -n "${E2E_BASE:-}" ]; then
  step "browser end to end against ${E2E_BASE}"
  node scripts/e2e.mjs "${E2E_BASE}"
fi

printf '\nALL GREEN\n'
