# Black Bat Flower — Tacca chantrieri — specimen implementation

Route: `/flower/bat-flower/`. The [research dossier](../research/bat-flower.md) records botanical sources, taxon placement, authored proportions, and evidence gaps. This page is the maintenance map for the specimen.

## Anatomy to preserve

Keep the two broad corrugated dark purple-black inner winged bracts, two ascending ovate-lanceolate outer bracts, cascading filiform bracteoles ("whiskers"), nodding umbel of four open flowers and two younger buds on curved pedicels, continuous six-ribbed inferior ovary + campanulate tube + six unequal recurved tepal lobes, six arched hooded stamens with tucked anther sacs, three-lobed notched stigma, and five glossy plicate basal leaves on curved petioles.

## Implementation map

- [BatFlower.tsx](../../components/flowers/bat-flower/BatFlower.tsx)
- [BatFlowerFoliage.tsx](../../components/flowers/bat-flower/BatFlowerFoliage.tsx)
- [batFlowerGeometry.ts](../../components/flowers/bat-flower/batFlowerGeometry.ts)
- [batFlowerLeaf.ts](../../components/flowers/bat-flower/batFlowerLeaf.ts)

Public dispatch lives in [Flower.tsx](../../components/flowers/Flower.tsx), with shared surface optics in [specimenTissue.ts](../../lib/three/specimenTissue.ts) and [specimenSurfaceDetail.ts](../../lib/three/specimenSurfaceDetail.ts).

## Motion and construction constraints

- All four involucral bracts and the four open perianth shells use `flexible: true` XPBD cages staying well below the 2,048 desktop / 512 mobile node ceilings while `BAT_FLOWER_MODEL` overview dedicated-head indexed inputs remain within budget.
- Every curved pedicel in `BAT_FLOWER_PEDICELS` terminates collinearly with its cluster's nodding floral axis, and every folded stamen, anther, style, and stigma stays strictly inside the closed perianth bud dome.
- Preserve sealed double-sided shells, positive thickness, matched open/folded normals, initialized morph targets on bracts, flowers, and basal leaves, and explicit geometry/material cleanup.

## Verification and limits

Species checks live in [bat-flower-specimen.test.ts](../../tests/bat-flower-specimen.test.ts) and [bat-flower.spec.ts](../../tests/browser/bat-flower.spec.ts), alongside cross-catalog checks in [portrait-anatomy.test.ts](../../tests/portrait-anatomy.test.ts), [specimen-tissue.test.ts](../../tests/specimen-tissue.test.ts), [garden-overview.test.ts](../../tests/garden-overview.test.ts), and [wind.test.ts](../../tests/wind.test.ts).

Inspect front, side, 45°, macro, bud, half bloom, and full bloom via `/dev/inspection/` on port 1607 after geometry or shader edits. Reversible bloom, optical scatter, and mechanical compliance remain authored choices rather than calibrated biological measurements.
