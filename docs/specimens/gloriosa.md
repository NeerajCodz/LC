# Gloriosa Lily — Gloriosa superba — specimen implementation

Route: `/flower/gloriosa/`. The [research dossier](../research/gloriosa.md) records botanical sources, taxon placement, authored proportions and evidence gaps. This page is the maintenance map for the specimen.

## Anatomy to preserve

Keep the nodding floral pedicel, six free clawed tepals with 3D crisped margins sweeping upward into a reflexed crown, six radiating stamens with bilobed versatile anthers, the three-lobed superior ovary, the abruptly angled trifid style and the tendril-tipped lanceolate leaves.

## Implementation map

- [Gloriosa.tsx](../../components/flowers/gloriosa/Gloriosa.tsx)
- [GloriosaFoliage.tsx](../../components/flowers/gloriosa/GloriosaFoliage.tsx)
- [gloriosaGeometry.ts](../../components/flowers/gloriosa/gloriosaGeometry.ts)
- [gloriosaLeaf.ts](../../components/flowers/gloriosa/gloriosaLeaf.ts)

Public dispatch lives in [Flower.tsx](../../components/flowers/Flower.tsx), with shared surface optics in [specimenTissue.ts](../../lib/three/specimenTissue.ts) and [specimenSurfaceDetail.ts](../../lib/three/specimenSurfaceDetail.ts).

## Motion and construction constraints

- The lower shoot anchors to `supportHeight = 0.52` while the upper stem, tendril-tipped leaves and curved pedicel flex together on the shared clamped bend curve.
- `gloriosaTepal` interpolates the tepal spine tangent angle across `open ∈ [0, 1]` so intermediate bloom states clear the ovary and stamens without chord shortcutting.
- All six tepals use `flexible: true` with desktop `[5, 9]` cages (360 nodes) and constrained `[3, 5]` cages (144 nodes), staying well within the 2,048 / 512 node ceilings.
- Preserve sealed double-sided shells, matched open/folded normals, initialized morph targets on leaves, and explicit geometry/material cleanup.

## Verification and limits

Species checks live in [gloriosa-specimen.test.ts](../../tests/gloriosa-specimen.test.ts) and cross-catalog checks in [portrait-anatomy.test.ts](../../tests/portrait-anatomy.test.ts), [specimen-tissue.test.ts](../../tests/specimen-tissue.test.ts), and [garden-overview.test.ts](../../tests/garden-overview.test.ts).

Inspect front, side, 45°, macro, bud, half bloom and full bloom via `/dev/inspection/` on port 1607 after geometry or shader edits. Reversible bloom, optical scatter and mechanical compliance remain authored choices rather than calibrated biological measurements.
