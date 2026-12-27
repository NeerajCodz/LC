# CAP-003: private reference partition preview

This offline tool seals declared development and held-out reference membership before fitting, then checks a declared fitting-input ledger against a separately pinned seal. An optional check hashes only byte views supplied by a trusted observer. Neither mode opens files, decodes media, makes network calls, distributes packages, or grants access. It does not complete [CAP-003 #30](https://github.com/NeerajCodz/LC/issues/30). The [CAP-001 protocol](../../docs/capture/protocol.md) still governs the separately reviewed records and rights.

## Run the synthetic checks

```sh
node --test pipelines/capture/reference-partition.test.mjs tests/evidence/tickets/CAP-001/check.test.mjs
```

The seal and declared-digest verifier accept plain parsed JSON. The optional byte verifier accepts plain data with byte views. They do not change the inputs. Invalid input returns `{ ok: false, errors: [{ path, code }, ...] }` with fixed codes and schema paths, not arbitrary keys, source IDs or values. This is a preview schema, not a public SDK or permanent API.

## Make a private seal

Pass `freezeReferencePartition(plan)` an object with exactly these keys:

| Field           | Contract                                                                          |
| --------------- | --------------------------------------------------------------------------------- |
| `schemaVersion` | `lc-capture-partition-preview/1`                                                  |
| `partitionId`   | Opaque non-placeholder ID                                                         |
| `frozenAt`      | Canonical UTC timestamp with milliseconds, for example `2026-02-03T04:05:06.789Z` |
| `entries`       | Array of reference rows (empty is not ready)                                      |

Each row has exactly the following fields. An ID is at most 64 ASCII characters: lowercase letters and digits with optional internal hyphens, starting with a letter. Use assigned IDs, not names or paths. A digest is 64 lowercase hexadecimal characters; repeated-character placeholders are invalid. Don't substitute a guess for a missing field.

| Field                                    | Contract                                                                                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `role`                             | Unique opaque ID; proposed `development` or `held-out` role                                                                                                                             |
| `specimenId`, `taxonResolution`, `stage` | Opaque individual ID or `null`; `resolved`, `unresolved` or `unknown`; a finite normalized stage in 0–1 or `null`                                                                       |
| `contentSha256`                          | Digest of the exact input bytes, or `null` if unavailable                                                                                                                               |
| `rawSha256s`                             | Nonempty, duplicate-free array of all original-source digests in the flattened lineage, or `null` if incomplete/unavailable. An untransformed original can name its own content digest. |
| `captureRecordSha256`                    | Digest of the exact separately retained CAP-001 record, or `null`                                                                                                                       |
| `grade`                                  | CAP-001 `E0` through `E4`, as declared; not verified or promoted by the checker                                                                                                         |
| `review`                                 | A structured external-review disposition, below                                                                                                                                         |

A withheld disposition contains only `state`: `unknown`, `restricted` or `denied`. A `reviewed` disposition contains exactly `state`, `receiptSha256`, `role`, `use`, `contentSha256`, `rawSha256s` and `captureRecordSha256`. Its role and input digests must agree with the known row fields, and the only paired uses are `development` / `protected-fitting` and `held-out` / `protected-evaluation`. The review digest references a separately checked receipt for those precise inputs and that use. It is not a signature or a permission check. Do not include an actual receipt, identity, location, path, credential, source URL or media.

Omissions remain in the receipt. Unknown/restricted/denied decisions, E0/E1 material, and unavailable content, original lineage or capture records cannot supply either candidate set. Null stage or identity remains unknown, not a measured or resolved value. Duplicate row IDs or known content digests anywhere reject the whole plan. An admitted row cannot list another row's explicitly derived content as an original, even when that other row is withheld. A declared untransformed original may list its own digest only as its sole source; claiming own content and other originals together is contradictory. A raw digest not backed by a known lineage row is a declaration, not a verified terminal. The checker does not infer or rewrite ancestry. Each candidate role's ancestry set includes content and all original digests; an overlap across candidate roles rejects the whole plan. Reusing an ancestor within one role is allowed. Separate images of one individual can belong to both roles when their original lineage is distinct and a separate reviewer approves that comparison.

A CAP-001 record describes one physical individual and visit. Rows may share its digest for different views, but their non-null specimen IDs must agree, including for withheld rows. A null ID stays unknown and is not filled from another row. Both fitting checks enforce this rule on previously pinned seals too: a conflicting seal is rejected even if its digest matches the pin. Consistent v1 receipts keep their format and canonical bytes. This check does not read the capture record or verify its identity.

On success, `sealed.payload` gives the exact entries, candidate ID arrays `development` and `heldOut`, and `withheld` IDs with fixed omission reasons. Status `ready-for-independent-review` only means both candidate lists are nonempty; otherwise it is `not-ready`. The receipt always says `requiresIndependentReview: true` and `releaseAllowed: false`. `canonicalJson` is compact UTF-8 JSON with fixed field order, entries sorted by ASCII ID, and ancestry sorted by lowercase digest. `sealed.digest` is the SHA-256 of those exact bytes.

## Check the later declared ledger

Give `verifyFittingInputs(sealed, expectedDigest, ledger)` the parsed reviewer-only envelope `{ payload, digest }`, the digest the reviewer independently pinned before fitting, and a ledger with exactly `fittingStartedAt` and `inputContentSha256s`. The time must have the same UTC format and be strictly after the declared freeze; the digest array must be nonempty and duplicate-free. It may be a subset of the known development content digests. Passing the envelope's own digest as the independent pin defeats the check.

Verification rebuilds the canonical receipt, including omissions and fixed flags, before comparing the attached and independently pinned digests. A not-ready receipt, edited membership, held-out, withheld, or unlisted input is rejected. A success means only `ledger-matches-declared-plan`. Keep the full receipt with the reviewer, not the fitting worker. A caller must independently bind the exact metadata to lawful custody, retain the external pin and evidence, restrict actual access, and observe fitting reads. No timestamp authority, clock attestation, hidden-access detection, proof of the supplied ancestry, calibration, scientific review, rights grant, or release is provided here. Actual capture conditions, protected holdout custody, measured comparisons and the full review board are still separate work.

## Bind observed input bytes (opt-in)

Use `verifyFittingByteInputs(sealed, expectedDigest, ledger)` with exactly
`fittingStartedAt` and a plain `inputBytes` array from a trusted fitting
observer. Use `Buffer` or `Uint8Array` views over fixed, non-shared,
non-detached backing buffers. Each SHA-256 covers only the view's byte range,
not bytes outside it. Digests are computed synchronously, without copying the
byte payloads or accepting declared hashes. The canonical seal, independent pin
and freeze time must pass before any supplied bytes are hashed. The same
nonempty membership and duplicate rules apply.

To bound synchronous preview work, submit at most 256 views, each at most
16 MiB, with at most 64 MiB across all views. Repeated and overlapping ranges
count each time they are supplied. A limit violation rejects the whole ledger
before hashing any view. These execution limits do not qualify material or
change the capture protocol.

A success means only `supplied-bytes-match-declared-plan`; it does not prove
that the observer saw every input, bind reads after this check, authorize
access, or allow release. Keep held-out and withheld material out of the fitting
worker. The return value contains no byte payloads, digests or source IDs.
