# DEC-004 selected artifact provenance follow-through

This adds exact identities to the existing class register without altering its policy or original rows. It is **partial factual evidence**, not closure of #59, legal advice, a source ownership finding, or permission to release. No source assets, raw references, private permissions or binaries are copied here.

## Findings and required treatment

- Eighteen selected baseline source files have Git blob and SHA-256 identities. Tracking a file or its commit author does not establish copyright ownership or contributor permission. None is marked cleared. MIT remains the owner's choice for code demonstrated to be LC-owned, not a default applied by this capture.
- `app/icon.svg` explicitly describes its Lucide Flower2 origin. The exact `lucide-react@1.43.0` LICENSE includes ISC plus a separate MIT notice for listed Feather-derived icons. Preserve and evaluate the applicable upstream notices rather than treating the emblem as wholly LC-owned. The receipt does not establish which icon list applies to every installed use.
- `scripts/patch-fiber.mjs` modifies three distribution files of `@react-three/fiber@9.7.0`. Its manifest declares MIT, but no notice filename matched in this installed package. Obtain/verify the relevant supplier notice and modified-file obligations before bundling; manifest metadata alone is insufficient.
- `three@0.185.0` has an MIT notice. `@fontsource/manrope@5.3.0` and `@fontsource/cormorant-garamond@5.3.0` include OFL-1.1 text naming the respective font projects. Their exact notice bytes are hashed, not reproduced. OFL treatment must stay distinct from LC's MIT choice; verify notice retention and any modification/name conditions against the font actually distributed.
- `app/layout.tsx` imports four font CSS files. The receipt hashes those CSS files and every referenced font file. These are direct input edges, **not** a build-output or runtime-download inventory. Production subsets, modifications and final notice inclusion remain unverified.
- The taxonomy manifest pins WFO June 2026 and declares CC0-1.0. `docs/FLOWERS.md` and the transform have separate identities. This receipt does not independently revalidate the supplier grant or clear the document's non-dataset inputs.
- Generated exports, capture consent, other dependencies, other source paths, references, previews, DCC inputs and mark/patent questions remain under the original register's unresolved/withheld rules. No blanket no-grant choice is invented on the owner's behalf.

## Reproduce

From a clone containing the frozen commit, with the baseline's exact installed dependencies:

```sh
python tests/evidence/tickets/DEC-004/artifacts/capture.py --repo . --node-modules /path/to/baseline/node_modules > /tmp/identifiers.json
cmp tests/evidence/tickets/DEC-004/artifacts/identifiers.json /tmp/identifiers.json
python -B tests/evidence/tickets/DEC-004/artifacts/test_capture.py
```

Capture is read-only. It verifies installed package names/versions, includes no local paths or contributor identities in output, and fails rather than silently substituting versions. Hashes identify locally installed bytes; no claim of independent upstream package-integrity verification is made. Five receipt tests cover structure and false-clearance/missing-edge controls. This evidence does not require browser, GPU or app tests because no product behavior changes.
