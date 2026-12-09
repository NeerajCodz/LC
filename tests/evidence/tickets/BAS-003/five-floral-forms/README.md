# Five floral forms: frozen CPU evidence

Companion to the Rose/Borage pilot, not a replacement catalog-wide receipt. For each listed fixture the command below captures three UV coordinates per surface at bloom inputs [0, .25, .5, .75, 1]. Stage arrays follow this order. Coordinates are in the local surface frame; each surface's eased openness is recorded. Direct organs retain authored and optional folded centerlines; instance groups keep separate prototype surfaces, organ controls, and all placement poses. These are authored geometry, not measured taxa or assembled mesh exports. Attachment data is recorded only where the fixture exposes a carrier. Authored stage samples for prototypes are local; they do not include per-instance stage timing.

| Fixture | Direct surfaces | Direct organs | Instance groups / placements | Pinned cage nodes |
|---|---:|---:|---:|---:|
| Gazania |65|1|3 / 96|84|
| Salvia |40|361|0 / 0|160|
| Nicotiana |14|99|0 / 0|70|
| Lantana |128|636|0 / 0|168|
| Echinacea |68|0|1 / 112|87|

**Motion.** The constrained full-bloom cages use the same nonidentity plant transform as the frozen five-floral-forms dynamics test, combined with the authored cluster transforms. Initial, gust, contact-control and release states store the first free node's transformed coordinates and the SHA-256 of the complete finite solver position array serialized as JSON. Each snapshot verifies pinned positions against rest. Independent fresh processes produce the same bytes; the harness asserts that the initial and gust digests differ. No new seed parameter is supplied; deterministic construction uses the frozen fixture. No interaction counts, whole-plant response, alternate origins, motion at other bloom stages, or biological mechanics are inferred.

**Replay.** From a clean checkout of `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` with locked dependencies (recorded Node v24.22.3, Linux x86_64), copy this directory to the same relative location. Run from repository root:

```bash
set -eo pipefail
D=tests/evidence/tickets/BAS-003/five-floral-forms
(cd "$D" && sha256sum -c SHA256SUMS)
for s in gazania salvia nicotiana lantana echinacea; do
  node --import tsx "$D/capture.ts" "$s" | cmp - "$D/$s.json"
done
```

Fresh capture and separate-process replay passed for all five fixture files. No pixels, GPU, Playwright, fidelity score, full test suite, or performance measurements are part of this receipt. Foliage outside these model fixtures, measured organ geometry, raw/display outputs and unlisted species are not covered. The original pilot's omissions describe its own run; this directory records only the five named deltas.
