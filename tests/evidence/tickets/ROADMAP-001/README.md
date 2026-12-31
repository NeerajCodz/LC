# ROADMAP-001 public-tracker crosswalk (draft)

Refs #174 AC3 preparation only. This is a reference index, not a completed roadmap
review. No release-scope matrix or original-plan equivalence is claimed.

## Observed source boundary

The public REST issue collection was fetched on 2026-12-09 UTC, ascending by
creation, with `state=all`, 100 entries per page. Six pages returned 590 unique
issue/PR numbers; the terminal Link header had no next page. Excluding the 55
records carrying `pull_request` left 535 issue bodies: 491 normal, 20 GPU, 24
Playwright. Recording those lanes does not execute them or establish acceptance.
This is a paginated observation, not an atomic repository snapshot or immutable
GitHub issue history. Each retained record pins its observed update time and
body SHA-256; every extracted source line has a 1-based position and hash.
GitHub issue URLs do not support immutable body-line anchors: line numbers here
refer only to the hashed body observation.

`public-source.json` contains sanitized metadata and controlled token references,
not full issue bodies, comments, personal contacts or private plan links.
`collect_public.py` can fetch a new collection into a fresh directory outside the
repository. The checked-in snapshot was collected with the same ordered REST
query, six Link-driven pages, unique-number checks and terminal check; its raw
bodies were kept outside the checkout. Recapture is deliberately separate from
reproducible offline regeneration. No original private plan was read.

## What this does and does not show

- All 42 package IDs declared in #174 R3 have at least one explicit parsed
  reference in another record or container. This is **reference presence**, not
  proof of matching deliverable/exit intent, complete leaf allocation, or AC3.
- 174 tickets have parsed direct §24.2 references; 361 do not. These gaps remain
  explicit, including specimen tickets. No parent inheritance, title matching or
  prefix inference fills them in. The parser accepts package IDs on a References
  line mentioning `24.2`; multi-line/other syntax is intentionally not inferred.
- 779 explicit Depends-on mentions resolve to unique ticket IDs. They remain
  distinct from 24 epic scope mentions. An epic mention is not a parent edge.
  The graph is not a verified complete executable dependency model.
- Source state is a dated observation only. Changing every issue to closed does
  not change this crosswalk's conclusions. No product evidence is evaluated.
- Normal/GPU/Playwright references remain separated. No roadmap gate, visual
  pilot, licensing clearance, specialist signoff, migration or release is passed.

## Reproduction and checks

From this directory, with Python 3 standard library:

```sh
python -B crosswalk.py --check
python -B -m unittest -v test_crosswalk.py
```

Nine methods cover the frozen snapshot, direct references, hierarchy/prerequisite
separation, closure non-evidence, missing coverage, duplicate IDs/packages/pages,
unrecognized package/lane, incomplete pagination, strict consecutive integer page ordinals, and raw-body sanitization.
The checked-in result regenerates byte-identically offline. Tests pin counts only
for this snapshot, not the project or a future collection.

To make a **new observation**, not overwrite history silently:

```sh
python -B collect_public.py /tmp/lc-roadmap-new-observation
python -B crosswalk.py --raw-dir /tmp/lc-roadmap-new-observation
```

Review raw-to-sanitized extraction independently before committing a refreshed
snapshot; review its body hashes against source where still retrievable. The
collector performs public GETs only. Local build/browser/GPU/Playwright tests
are not applicable to these isolated Python metadata files. Product behavior
and acceptance remain untested. Keep #174 open and this PR in draft.

Review correction: both raw ingestion and offline regeneration reject skipped, repeated,
non-integer, boolean, string or reordered page ordinals. Seven added malformed
ordinal controls first reproduced acceptance, then passed after the shared validator.
The ordinal correction leaves captured inputs and coverage unchanged. A subsequent
punctuation correction re-extracts the same hashed bodies: seven ticket reference rows now gain correctly parsed tokens; five previously
unmapped tickets become directly mapped, reducing unmapped tickets from 366 to 361. Sentence-final
periods are accepted; dotted suffixes, repeated dots and attached word suffixes are
rejected. No indirect mappings were introduced.
