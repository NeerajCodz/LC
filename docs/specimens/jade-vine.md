# Jade Vine — Strongylodon macrobotrys — specimen implementation

Route: `/flower/jade-vine/`. The [research dossier](../research/jade-vine.md) records botanical sources, taxon placement, authored proportions, and evidence gaps. This page is the maintenance map for the specimen.

## Anatomy to preserve

Keep the supported counter-clockwise twining woody shoot, four alternate compound trifoliate leaves on curved petioles with petiolules, the pendant hanging raceme rachis with twelve attached pedicels, nine mature turquoise-jade claw-shaped papilionoid flowers (reflexed banner, short wings, long upward-hooked beak keel, round-toothed campanulate calyx, nine united + one free diadelphous stamens, curved style) and three younger terminal buds.

## Implementation map

- [JadeVine.tsx](../../components/flowers/jade-vine/JadeVine.tsx)
- [JadeVineFoliage.tsx](../../components/flowers/jade-vine/JadeVineFoliage.tsx)
- [jadeVineGeometry.ts](../../components/flowers/jade-vine/jadeVineGeometry.ts)
- [jadeVineLeaf.ts](../../components/flowers/jade-vine/jadeVineLeaf.ts)

Public dispatch lives in [Flower.tsx](../../components/flowers/Flower.tsx), with shared surface optics in [specimenTissue.ts](../../lib/three/specimenTissue.ts) and [specimenSurfaceDetail.ts](../../lib/three/specimenSurfaceDetail.ts).

## Motion and construction constraints

- The lower woody shoot locks to `supportHeight = 0.68` while the upper arch, trifoliate leaves, and pendant raceme flex on the shared clamped bend curve.
- All twelve raceme flower clusters pivot around their pedicel attachment tips in cluster 0 coordinates so wind and contact never detach a blossom from its pedicel.
- Keel and wing petals articulate downward around the calyx hinge on touch/pulse without rotating the enclosed stamens and style, echoing the species' bat-pollination keel depression.
- Preserve sealed double-sided shells, matched open/folded normals, initialized morph targets on trifoliate blades, explicit geometry/material cleanup, `1,179 / 432` contact cage ceilings, and the `12,948` (`<= 13,500`) overview indexed-input footprint.

## Verification and limits

Species checks live in [jade-vine-specimen.test.ts](../../tests/jade-vine-specimen.test.ts), browser checks in [jade-vine.spec.ts](../../tests/browser/jade-vine.spec.ts), and cross-catalog checks in [portrait-anatomy.test.ts](../../tests/portrait-anatomy.test.ts), [specimen-tissue.test.ts](../../tests/specimen-tissue.test.ts), [garden-overview.test.ts](../../tests/garden-overview.test.ts), and [wind.test.ts](../../tests/wind.test.ts).

Inspect front, side, 45°, macro, bud, half bloom, and full bloom via `/dev/inspection/` on port 1607 after geometry or shader edits. Reversible bloom, optical scatter, and mechanical compliance remain authored choices rather than calibrated biological measurements.
