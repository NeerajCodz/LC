# BAS-001 · Migration-start provenance

Captured at UTC 2026-12-09 from clean `main` commit `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, tree `45c9666a11dc78126da860bbe083c381940292fa`. The capture checks tracked and untracked changes outside this evidence directory. Source, package and lock SHA-256 values, full importer specs/resolutions, system and exact tool versions are in [capture.txt](capture.txt). The source map checks against paths actually tracked by Git.

**What was observed:** 87 declared slugs, 55 initial records and 32 pushed records. The two sets match with no duplicates; the observed final sort changes order only. [inventory.json](inventory.json) keeps declaration order and catalog insertion order, not inferred runtime ordering. No historical count is an assertion. Port 1607 appears in both Next scripts, Playwright base URL and web server URL. Playwright starts `npm run dev`; no production mode, network or server availability was tested.

**Tool identity:** Node v24.22.3; project pnpm 10.28.2, explicitly selected rather than the host default 11.25.0. The lock resolves the `typescript` alias to the 6.0.2 wrapper, which loads TypeScript parser 6.0.3. The separate native compiler alias is not the parser. The documented Node minimum is 22.12; runtime, OS image, shell, Git, npm, and coreutils versions are observations, not repository pins. The frozen pnpm installation succeeded with the warnings in [install.txt](install.txt); dependency build approvals were not changed. These warnings are not product test results.

**Replay from repository root:** use a clean checkout of the specified revision with this evidence directory copied into place (or this PR with no other differences). Use the specified Node version and pnpm on PATH; e.g. install pnpm@10.28.2 into a temporary tools prefix and prepend its bin directory. Set writable pnpm state/cache if required.

```sh
pnpm --version                 # must be 10.28.2
pnpm install --frozen-lockfile
e=tests/evidence/tickets/BAS-001
out=$(mktemp -d)
bash "$e/capture.sh" "$out"
cmp "$e/inventory.json" "$out/inventory.json"
(cd "$e" && sha256sum -c SHA256SUMS)
```

The transcript includes all command output; checkout paths are displayed as `<checkout>`. The install invocation used an explicit writable pnpm store (`--store-dir`); progress, paths, host details and timings may differ on replay. SHA256SUMS authenticates the archived contents against accidental drift, not the identity of an independent signer. Inventory comparison and scans fail on unknown array uses, unsupported entries, duplicate or mismatched identities, port changes, or missing source anchors. Only the provenance fixtures ran here. The earlier plan audit and pre-existing docs are historical context; **no** app suite, browser/render/device capture, perf benchmark, scientific validation, migration parity, or rights clearance is established.
