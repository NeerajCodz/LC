# Love-in-a-Mist — Nigella damascena — specimen implementation

Route: `/flower/nigella/`. The [research dossier](../research/nigella.md) records botanical sources, taxon placement, authored proportions, and evidence gaps. This page is the maintenance map for the specimen.

## Anatomy to preserve

Keep the five clawed starry sky-blue petaloid sepals, the whorl of five finely dissected feathery involucral bracts cradling the floral base, the eight instanced two-lipped tubular nectar petals with paired pseudonectaries, the thirty spiraled stamens, the swollen five-carpellate horned capsule with five long twisting styles, and the alternate pinnatisect cauline leaves.

## Implementation map

- [Nigella.tsx](../../components/flowers/nigella/Nigella.tsx)
- [NigellaFoliage.tsx](../../components/flowers/nigella/NigellaFoliage.tsx)
- [nigellaGeometry.ts](../../components/flowers/nigella/nigellaGeometry.ts)
- [nigellaLeaf.ts](../../components/flowers/nigella/nigellaLeaf.ts)

Public dispatch lives in [Flower.tsx](../../components/flowers/Flower.tsx), with shared surface optics in [specimenTissue.ts](../../lib/three/specimenTissue.ts) and [specimenSurfaceDetail.ts](../../lib/three/specimenSurfaceDetail.ts).

## Motion and construction constraints

- Cluster 0 uses `anchoredHeadCluster(0.76, -0.1, 1, 0.015)` so the tilted floral head pivots around the stem-to-receptacle junction without detaching or leaving a stem stub behind the receptacle.
- All five sepals use `flexible: true` with desktop `[4, 7]` cages and constrained `[2, 4]` cages; the swollen 5-carpellate capsule and floral receptacle act as pinned `contactObstacle: true` patches.
- Fine involucral bract forklets use `fine: true` and narrow organs use `overviewSides: 3` while the instanced bilabiate nectary tubes use `overviewColumns: 5`, keeping the overview dedicated-head indexed inputs comfortably within budget while retaining full organ structure in focused tiers.
- Preserve sealed double-sided shells, matched open/folded normals, initialized morph targets on cauline leaves, and explicit geometry/material cleanup.

## Verification and limits

Species checks live in [nigella-specimen.test.ts](../../tests/nigella-specimen.test.ts) and browser coverage in [nigella.spec.ts](../../tests/browser/nigella.spec.ts), alongside cross-catalog checks in [portrait-anatomy.test.ts](../../tests/portrait-anatomy.test.ts), [specimen-tissue.test.ts](../../tests/specimen-tissue.test.ts), [garden-overview.test.ts](../../tests/garden-overview.test.ts), and [wind.test.ts](../../tests/wind.test.ts).

Inspect front, side, 45°, macro, bud, half bloom, and full bloom via `/dev/inspection/` on port 1607 after geometry or shader edits. Reversible bloom, optical scatter, and mechanical compliance remain authored choices rather than calibrated biological measurements.
