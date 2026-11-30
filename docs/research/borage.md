# Borage — Borago officinalis

Evidence reviewed 30 November 2026. This study models a flowering shoot of _Borago officinalis_ L. (`wfo-0000568964` in the pinned World Flora Online June 2026 release) bearing a nodding scorpioid cyme of vivid cobalt-blue five-lobed flowers, rather than white-flowered cultivars or fruiting stages.

## Botanical evidence

- [Kew Plants of the World Online](https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:113618-1), [IPNI (`113618-1`)](https://www.ipni.org/n/113618-1), and [World Flora Online (`wfo-0000568964`)](https://list.worldfloraonline.org/wfo-0000568964) place _Borago officinalis_ as an accepted annual species in family Boraginaceae.
- Floristic treatments reviewed for this study (Jepson eFlora, Burke Herbarium, Oxford Plants 400, and Flora Europaea summaries) describe a coarsely hispid-bristly branching herb (`15–60 cm`) with alternate, ovate to oblong-lanceolate, wrinkled leaves — lower leaves petiolate, upper cauline leaves smaller and subsessile to clasping — covered in stiff trichomes often arising from swollen bases.
- Flowers are borne in loose, curling, bracteate scorpioid cymes that progressively uncoil as nodding pedicellate flowers open sequentially from base to tip.
- The deeply five-parted, persistent bristly green calyx has narrow linear-lanceolate lobes (`~8–15 mm`) alternating with the corolla lobes.
- The vivid blue rotate-stellate corolla (`~15–25 mm` diameter) consists of a very short basal tube (`~2–3 mm`) flaring into five spreading to slightly reflexed, acutely pointed ovate-lanceolate lobes, crowned at the throat mouth (opposite the corolla lobes) by five conspicuous, raised, white, emarginate (notched) pocket-like faucal scales (fornices).
- Five stamens alternate with the corolla lobes on short dilated filaments; each filament extends dorsally into a prominent erect linear-horn appendage (`~3 mm`), while the five dark purple-black connivent anthers converge around the central filiform style and small capitate stigma into a prominent central beak-like cone above a four-parted superior ovary.

## Construction and authored interpretation

- **Hispid stem and arching scorpioid cyme**: A bristly herbaceous stem (`stemLength: 1.72`, `stemRadius: 0.032`) carries geometric stem bristles (`borageStemHairs`) rooted on actual stem vertices. At the stem apex, cluster 0 carries a continuous Euler-spiral scorpioid cyme axis (`borageCymeAxis`), three leafy cyme bracts, and six curved nodding pedicels meeting each flower receptacle collinearly with its local floral `+Y` axis.
- **Six-cluster sequential cyme**: Four mature/opening nodding star flowers (`clusters 1–4`) unfold sequentially (`delay: 0..0.09`) along the uncoiled arch at varied outward-and-downward poses so front, 45°, side, and macro presets reveal both full star faces and nodding profiles, while two smaller terminal buds (`clusters 5–6`) remain coiled in the scorpion-tail crook.
- **Short corolla tube, five star lobes, and raised white faucal scales**: Each flower combines a short periodic fused basal tube (`SpecimenSurface`, `role: "tube"`) with five separate flexible ovate-acuminate star lobes (`role: "petal"`, `flexible: true`) whose spine tangent angles integrate smoothly from a closed 5-ribbed conical bud (`open = 0`) to slightly reflexed star points (`open = 1`). Opposite each corolla lobe at the throat, a thick pocket-shaped white emarginate faucal scale (`tissue: "inner"`) rises into a notched crown.
- **Connivent anther beak, appendages, style, and hairy calyx**: Alternating with the lobes and scales, five short pale dilated filaments carry five erect dark violet-black basal appendages and five dark purple-black connivent anthers tapering tightly around a central style and superior ovary. Five linear-lanceolate green calyx lobes (`role: "calyx"`) wrap outside the closed bud (`open = 0`), spread cleanly behind the corolla (`open = 1`), and carry quality-scaled geometric bristle hairs (`fine: true`, `bloomMorph: true`) rooted on the real calyx surface.
- **Bristly ovate foliage**: Five alternate cauline leaves combine a winged petiole, a rugose ovate-lanceolate blade (`BORAGE_LEAF`) with undulate margins, and quality-scaled stiff trichomes (`borageLeafHairs`) rooted directly on upper and lower blade vertices across both open and folded morph poses. Counts, angles, dimensions, pigment gradients, relief heights, and spring/compliance parameters are authored interpretations rather than measured physical constants.
- **Pigmentation and surface optics**: `specimenTissueShader("borage")` layers a pale crystalline throat halo, deeper royal-blue central midribs, and anti-aliased (`fwidth`) longitudinal venation over vivid cobalt-blue petal gradients (`PETAL_PALETTES.borage`), paired with crisp ivory-white faucal scales (`specimenTissueColor("borage", "inner")`) and micro-relief (`SPECIMEN_SURFACE_RELIEF.borage`).

## Limitations and evidence gaps

- Reversible UI bloom from open star back to closed bud is an interactive inspection control rather than a biological reopening process.
- Stiffness, damping, petal compliance, trichome density, and optical scattering coefficients are authored parameters; no species-specific biomechanical or spectrophotometric measurements were adopted.
- Single-shoot presentation omits multi-branched basal rosettes, pink-to-blue anthocyanin bud transition kinetics, and mature four-nutlet schizocarp fruiting stages.
- Companion implementation details and verification entry points live in [the specimen guide](../specimens/borage.md).
