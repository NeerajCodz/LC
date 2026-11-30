# Borage — Borago officinalis — specimen implementation

Route: `/flower/borage/`. The [research dossier](../research/borage.md) records botanical sources, taxon placement, authored proportions, and evidence gaps. This page is the maintenance map for the specimen.

## Anatomy to preserve

Keep the arching, bristly herbaceous stem, the Euler-spiral scorpioid cyme with collinear nodding pedicels and leafy bracts, six floral clusters (four sequential star flowers plus two persistent coiled terminal buds), each flower's short basal corolla tube, five pointed slightly reflexed cobalt-blue lobes, five raised white notched faucal scales opposite the lobes, five alternating dilated filaments with erect dark basal appendages and five connivent dark purple-black anthers forming a central beak around the style and superior ovary, persistent hairy five-lobed green calyces, and bristly ovate cauline leaves with quality-scaled trichomes.

## Implementation map

- [Borage.tsx](../../components/flowers/borage/Borage.tsx)
- [BorageFoliage.tsx](../../components/flowers/borage/BorageFoliage.tsx)
- [borageGeometry.ts](../../components/flowers/borage/borageGeometry.ts)
- [borageLeaf.ts](../../components/flowers/borage/borageLeaf.ts)

Public dispatch lives in [Flower.tsx](../../components/flowers/Flower.tsx), with shared palettes, foliage metadata, structures, wind, and surface optics in [palettes.ts](../../lib/flowers/palettes.ts), [foliage.ts](../../lib/flowers/foliage.ts), [structures.ts](../../lib/flowers/structures.ts), [wind.ts](../../lib/flowers/wind.ts), [specimenTissue.ts](../../lib/three/specimenTissue.ts), and [specimenSurfaceDetail.ts](../../lib/three/specimenSurfaceDetail.ts).

## Motion and construction constraints

- The stem bends along the shared clamped cantilever curve with zero root displacement and slope; stem bristles (`borageStemHairs`) attach to real stem vertices via `BotanicalStem`'s `extras` slot so they deform with stem growth and wind.
- All 30 corolla lobes (`6` flowers × `5` lobes) use `flexible: true` with desktop `[3, 5]` mature / `[2, 3]` young-bud cages (600 total nodes) and constrained `[2, 3]` cages (360 total nodes), remaining well within the 2,048 / 512 node ceilings.
- Preserve `ambientSurfaceBatching: true` and compact `overview` tessellation (`overviewColumns`/`overviewRows`/`overviewSides`) so `BORAGE_MODEL` stays within the dedicated overview indexed-input budget (`<= 13,500` inputs).
- Preserve sealed double-sided shells, positive thickness, matched open/folded normals, initialized morph targets on leaves and trichome meshes, explicit geometry/material disposal, and empirical `portraitBounds` + `headCenter` framing (`cameraElevation: 0.04`).

## Verification and limits

Species checks live in [borage-specimen.test.ts](../../tests/borage-specimen.test.ts) and browser coverage in [borage.spec.ts](../../tests/browser/borage.spec.ts), with cross-catalog checks in [portrait-anatomy.test.ts](../../tests/portrait-anatomy.test.ts), [specimen-tissue.test.ts](../../tests/specimen-tissue.test.ts), [garden-overview.test.ts](../../tests/garden-overview.test.ts), and [wind.test.ts](../../tests/wind.test.ts).

Inspect front, side, 45°, macro, bud, half bloom, and full bloom via `/dev/inspection/` on port 1607 after geometry or shader edits. Reversible bloom, optical scatter, and mechanical compliance remain authored choices rather than calibrated biological measurements.
