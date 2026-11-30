# Red Kangaroo Paw — Anigozanthos manglesii — specimen implementation

Route: `/flower/kangaroo-paw/`. The [research dossier](../research/kangaroo-paw.md) records botanical sources, taxon placement, authored proportions and evidence gaps. This page is the maintenance map for the specimen.

## Anatomy to preserve

Keep the two-ranked equitant basal fan of sword-like strap leaves, the velvety crimson scape branching at the apex into a secund two-branch raceme, curved crimson pedicels with floral bracts, bicolored crimson-to-emerald curved tubular perianths split along the ventral side into six reflexed claw-like tepal lobes, six exserted stamens with aligned yellow basifixed anthers, long exserted green styles, and closed terminal developing buds.

## Implementation map

- [KangarooPaw.tsx](../../components/flowers/kangaroo-paw/KangarooPaw.tsx)
- [KangarooPawFoliage.tsx](../../components/flowers/kangaroo-paw/KangarooPawFoliage.tsx)
- [kangarooPawGeometry.ts](../../components/flowers/kangaroo-paw/kangarooPawGeometry.ts)
- [kangarooPawLeaf.ts](../../components/flowers/kangaroo-paw/kangarooPawLeaf.ts)

Public dispatch lives in [Flower.tsx](../../components/flowers/Flower.tsx), with shared surface optics in [specimenTissue.ts](../../lib/three/specimenTissue.ts) and [specimenSurfaceDetail.ts](../../lib/three/specimenSurfaceDetail.ts).

## Motion and construction constraints

- All seven perianths use `flexible: true` with `pinRows: 1` anchoring the crimson inferior ovary base to its pedicel insertion. Desktop `[12, 6]` cages produce `637` whole-plant nodes and constrained `[6, 5]` cages produce `294`, staying well within the `2,048` / `512` node ceilings.
- Overview uses `overviewColumns: 12` (aligning directly with the six tepal lobe centers and five inter-tepal sinuses) and `overviewRows: 5` on open flowers (`4` on terminal buds) with `overviewSides: 3` on stamens, styles, bracts and pedicels to keep dedicated overview indexed inputs below `13,500`.
- Preserve sealed double-sided shells, positive wall separation across bud and open poses, matched open/folded normals, initialized morph targets on basal blades, explicit resource disposal and empirical `portraitBounds`.

## Verification and limits

Species checks live in [kangaroo-paw-specimen.test.ts](../../tests/kangaroo-paw-specimen.test.ts) and [kangaroo-paw.spec.ts](../../tests/browser/kangaroo-paw.spec.ts), alongside cross-catalog checks in [portrait-anatomy.test.ts](../../tests/portrait-anatomy.test.ts), [specimen-tissue.test.ts](../../tests/specimen-tissue.test.ts), [garden-overview.test.ts](../../tests/garden-overview.test.ts) and [wind.test.ts](../../tests/wind.test.ts).

Inspect front, side, 45°, macro, bud, half bloom and full bloom via `/dev/inspection/` on port 1607 after geometry or shader edits. Reversible bloom, optical velvet scatter and mechanical compliance remain authored choices rather than calibrated biological measurements.
