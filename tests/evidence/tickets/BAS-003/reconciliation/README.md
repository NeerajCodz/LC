# Frozen V1 CPU evidence index (Refs #16)

All 87 BAS-001 catalog identities have one attributable receipt at the evidence commit in `coverage.json`. This is an index of previously committed measurements, **not** a new measurement, a V2 port, a performance result or whole-specimen acceptance. The historical pilot's 85 omissions are correct for that pilot. Its receipt has not been revised.

| Witness | Slugs | Read the pointer as |
| --- | ---: | --- |
| Local geometry | 84 | Some local object, surface landmarks, buffers or coordinates; not necessarily the whole plant. |
| Per-head mesh hashes | 3 | Authored head placements and hashed whorl prototypes rather than sampled whole heads. The pointer selects the first whorl as a witness; see the record for the remaining heads. |
| Organ morphology | 15 | Explicit selected organ or organ assembly with geometry or authored centerlines, not an organ count, radius summary or proof of biological accuracy. |
| Pose or morph | 73 | Authored placements, shape targets, controlled bloom/opening inputs or mesh poses; **not** proof of movement at runtime. |
| Timed solver | 41 | An actual stepped CPU cage simulation in the individual capture; not the live application frame loop, whole-plant dynamics, or calibrated mechanics. |
| Visual | 0 | No image comparison or GPU/browser evidence in scope. |

A null witness means **not indexed in this dimension**, not “this flower lacks the feature.” Witnesses are conservative entry points, not an assertion that every record measures the same quantity. Follow `source` then its `record` or dimension JSON pointer for the original values; the empty record pointer denotes a whole-document adapter. Every input's Git blob and SHA-256 are in the source table; paths refer to the immutable evidence commit, while `v1Source` is the separate application commit. Morning glory binds through the pinned capture script's explicit import, not a slug inferred from its filename. Keyed species and explicitly mapped compound records are not interpreted as list rows.

From a full clone containing the evidence commit, using Python 3 and Git (no package installation):

```sh
cd tests/evidence/tickets/BAS-003/reconciliation
python3 reconcile.py
python3 -B -m unittest -v test_reconcile
python3 reconcile.py --emit | cmp - coverage.json
```

These commands read historical blobs, not working-tree versions of historical receipts. To extend the snapshot, review every new receipt's frozen revision, binding and scope, explicitly update the adapters, update the evidence pin, and regenerate. A new unrecognized receipt fails closed. For #16, the absent visual lane and other unmeasured dimensions remain open; the count 87 is not a closure criterion.
