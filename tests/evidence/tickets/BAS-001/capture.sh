#!/usr/bin/env bash
# Run from repository root with exact pnpm on PATH; outputs go outside checkout.
set -euo pipefail
export LC_ALL=C
D=tests/evidence/tickets/BAS-001
OUT=${1:?pass an empty output directory}
mkdir -p "$OUT"
[[ -z "$(ls -A "$OUT")" ]] || { echo "output directory is not empty" >&2; exit 1; }
exec > >(sed -u "s|$PWD|<checkout>|g" | tee "$OUT/capture.log") 2>&1
run() { printf '\n$'; printf ' %q' "$@"; printf '\n'; "$@"; }
commit=6c3604f3b660f96d1cb708fa9261b44c0e8a78d5
run git rev-parse HEAD
run git rev-parse "$commit^{tree}"
# Replay may be run on the evidence PR itself, provided *all* tracked inputs
# outside the ticket directory still exactly match the recorded base.
run git diff --exit-code "$commit" -- . ":(exclude)$D"
run git ls-files --others --exclude-standard -- . ":(exclude)$D"
[[ -z "$(git ls-files --others --exclude-standard -- . ":(exclude)$D")" ]]
run git --version
run bash --version
run uname -srm
run cat /etc/os-release
run sha256sum --version
run node --version
run node -p 'JSON.stringify({platform:process.platform,arch:process.arch,versions:process.versions})'
run pnpm --version
[[ "$(pnpm --version)" == "10.28.2" ]]
run npm --version
run grep -A3 "^  .@typescript/typescript6@6.0.2" pnpm-lock.yaml
run node -p 'JSON.stringify({specifier:require("./package.json").devDependencies.typescript,installed:require("typescript/package.json").version,parser:require("typescript").version})'
run sha256sum package.json pnpm-lock.yaml lib/flowers/types.ts lib/flowers/catalog.ts README.md docs/development.md playwright.config.ts
run node -p 'JSON.stringify(require("./package.json"),null,2)'
# Preserve complete root importer (including peer resolution contexts).
run sed -n '1,/^packages:$/p' pnpm-lock.yaml
run pnpm list --depth 0
run grep -nE '1607|webServer|command:' playwright.config.ts
run grep -nE -- '--port|Next.js 22|Use Node.js|port 1607|\*\*1607\*\*' package.json docs/development.md
run node "$D/contracts.mjs"
run node --test "$D/inventory.test.mjs"
printf '\n$ node %s/inventory.mjs > inventory.json\n' "$D"
node "$D/inventory.mjs" > "$OUT/inventory.json"
run cat "$OUT/inventory.json"
(cd "$OUT"; run sha256sum inventory.json)
