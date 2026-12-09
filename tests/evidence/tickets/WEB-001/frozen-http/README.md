# WEB-001 frozen V1 HTTP baseline (draft preparation)

Refs [#193](https://github.com/NeerajCodz/LC/issues/193), R1 / AC1. This is a **before-migration server baseline**, not the migration, a release candidate, or acceptance of WEB-001. QA-M9 and the rest of the ticket remain open.

## Observed, not assumed

A fresh unchanged production build of `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` generated 94 pages. Two newly started local production server processes on **127.0.0.1:1607** each produced the same normalized matrix: **87 specimens, 270 cases, 531 HTTP responses**. The observer sends plain `GET` with `Accept: text/html`, does not execute JavaScript, and explicitly follows only the recorded local redirects.

| Request class | Actual frozen response and follow-through |
| --- | --- |
| `/flower/<slug>/` (87) | HTTP 200; one server-rendered title matching the pinned catalog name. |
| `/flower/<slug>` (87) | HTTP 308 `Location: /flower/<slug>/`, then the matching title. |
| `/?flower=<slug>` (87) | **HTTP 200**, no `Location`; Next's `__next-page-redirect` refresh plus `NEXT_REDIRECT;replace;/flower/<slug>;308;` template digest. Following that emitted URL reaches the above 308 and final 200. This is not an HTTP 308 on the original legacy request. |
| `/`, `/gallery/` | HTTP 200 with the expected page title and `BAILOUT_TO_CLIENT_SIDE_RENDERING`. The gallery requires client execution; that execution was not tested. |
| `/garden/` | HTTP 200 with the garden title, without that bailout marker. |
| Unknown canonical slug | HTTP 404 and `noindex`; no silent redirect to another flower. |
| Unknown/empty legacy query, two distinct or identical `flower` query values | HTTP 200 gallery shell plus the client-rendering marker; no redirect. |
| `/dev/inspection/` | **HTTP 200**, `noindex`, and `NEXT_HTTP_ERROR_FALLBACK;404` template digest. This records Next's streamed not-found signal, not a transport-level 404. No inspection UI/browser was executed or checked. |

Next's pinned local documentation describes streamed redirects; no production route code or configuration was altered to force a preferred status. HTTP-200 alone is deliberately insufficient in the validator. Canonical titles are **server metadata identity only**, not visible specimen pixels, successful hydration, rendering, controls or geometry identity.

## Inputs, output and replay

- `receipt.json`: catalog IDs/names loaded from the frozen module, exact source/build fingerprints, toolchain and per-hop semantic observations. It deliberately omits HTML payloads, dynamic request tokens and timestamps so normalized replay comparison is meaningful. It is **not a raw wire archive or proof of byte-identical HTML**.
- `probe.py`: live observer and strict offline validator. It starts and stops its own production process group, refuses an already occupied port, follows no external URL and preserves streamed errors/bailouts instead of treating them as successful UI.
- `test_probe.py`: helper validation/false-positive controls. Their small synthetic rows are labelled helper tests, never substituted for the actual recorded 87-flower matrix.
- `verification.txt`: commands, exact outcomes, environment failures and limitations.

Use Node **24.22.3**, pnpm **10.28.2**, Next **16.3.4** and an isolated checkout at the full source SHA. `PNPM_JS` below is the locally verified pnpm 10.28.2 executable, not the environment's pnpm 11 shim. A separate clean install was **not** established: this run copied the matching baseline dependency tree, checked installed/source lockfile byte equality, then performed a fresh build. Do not use a symlink to someone else's mutable build/dependency tree.

```sh
# In the isolated frozen source:
node "$PNPM_JS" run build
# Start/stop and HTTP observation happen together in one process namespace:
python -B "$EVIDENCE/probe.py" --source "$FROZEN" --pnpm "$PNPM_JS" --out first.json
python -B "$EVIDENCE/probe.py" --source "$FROZEN" --pnpm "$PNPM_JS" --out second.json
cmp first.json second.json

# From the evidence checkout, without a server:
python -B -m unittest discover -s tests/evidence/tickets/WEB-001/frozen-http -p 'test_*.py'
python -B tests/evidence/tickets/WEB-001/frozen-http/probe.py --verify tests/evidence/tickets/WEB-001/frozen-http/receipt.json
```

Offline validation checks consistency of the saved receipt, **not** a fresh runtime or external attestation. Fresh captures pin the source and selected build manifests, require unchanged tracked files and compare installed/source lockfiles. A future rebuild may generate a different Next build ID; compare per-hop semantics separately rather than relabelling its artifact hash as identical.

## Boundaries

No V2 app move, public SDK import, package release, staging deployment, browser automation, Playwright, GPU, screenshots or fresh visual evidence. The dev server and browser-mode command bindings were not executed. This does not clear #16/#147, establish WEB-001 AC2–AC4, or demonstrate V2 compatibility. A later migrated app must be measured independently against this baseline; do not certify it by replaying the old checkout.
