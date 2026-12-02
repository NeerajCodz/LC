# Black Bat Flower — Tacca chantrieri

Evidence reviewed 30 November 2026. This study models a single flowering scape and basal rosette of _Tacca chantrieri_ André (`wfo-0000567593` in the pinned World Flora Online June 2026 release, tracked in [the target inventory](../FLOWERS.md)), rather than white-bracted _T. integrifolia_, polymorphic leaf variants, or cultivated hybrids.

## Botanical evidence

- [World Flora Online (`wfo-0000567593`)](https://list.worldfloraonline.org/wfo-0000567593) places _Tacca chantrieri_ André as an accepted rhizomatous perennial in family Dioscoreaceae (older floras, including Flora of China Vol. 24, p. 274, place genus _Tacca_ in Taccaceae).
- Flora of China (eFloras Vol. 24, p. 274) and NParks Flora & Fauna Web accounts reviewed for this study describe an erect leafless scape rising above a basal cluster of large, simple, broadly elliptic to oblong-lanceolate, glossy green leaves (`17–55 cm` long, `4.4–22 cm` wide) on curved petioles (`11–43 cm`) with depressed arcuate-pinnate veins creating a pleated/plicate surface.
- The terminal umbel is framed by four decussate, dark purple to purplish-black sessile involucral bracts: two smaller ovate-lanceolate outer bracts (`~4.5–5.5 × 2–2.5 cm`) and two much broader, spreading wing-like inner bracts (`~6–6.5 × 4–5 cm` or wider across the display).
- Numerous thread-like, cascading filiform bracteoles (`~20–32 cm`) hang below the umbel interspersed among nodding pedicellate flowers (`1.2–4 cm` pedicels).
- Each individual flower has a 6-ribbed inferior ovary beneath a short campanulate perianth tube with six dark purplish-brown to blackish lobes in two whorls of three (three narrower outer lobes and three broader, recurved inner lobes), six short stamens with broad arched helmet-like hoods cupping the introrse anthers, and a short stout style terminating in a three-lobed, notched umbrella-like stigma.

## Construction and authored interpretation

- **Umbel and four involucral bracts**: A stout upright scape (`stemLength: 2.05`) supports an umbel hub (`BAT_FLOWER_HUB`) in cluster `0`, carrying two broad corrugated wing-like inner involucral bracts (`batWingBract`) and two ascending ovate-lanceolate outer bracts (`batOuterBract`) as flexible `SpecimenSurface` shells with matched open and closed-bud poses.
- **Nodding six-parted umbel and cascading whiskers**: Six curved umbel pedicels (`BAT_FLOWER_PEDICELS`) arrive collinearly at four open nodding flowers and two younger terminal buds (`clusters 1–6`). Each flower models a continuous periodic 6-ribbed inferior ovary, short campanulate tube and six unequal recurved lobes (`batFlowerPerianth`), enclosing six arched hooded stamens, six bilobed anther sacs, a central style and three notched stigma lobes. Sixteen cascading filiform bracteoles (`createWhiskerBracteoles`) hang from the umbel hub with sealed tapered tips and curled bud poses.
- **Basal plicate foliage on curved petioles**: Five basal leaves (`BAT_FLOWER_LEAF_NODES`) rise from the rhizome crown on curved petioles (`BAT_FLOWER_PETIOLE`) into broad, glossy, arcuately corrugated blades (`BAT_FLOWER_LEAF`) with initialized morph targets and distinct upper/lower roughness (`0.36` adaxial / `0.56` abaxial).
- **Pigmentation and surface optics**: `specimenTissueShader("bat-flower")` pairs deep velvety purple-black pigments (`PETAL_PALETTES["bat-flower"]`, `TISSUE_RESPONSE["bat-flower"]`) with `fwidth`-antialiased radiating bract veins (`region 0`), a six-ribbed olive-plum inferior ovary base and dusky inner perianth throat (`region 1`), and surface micro-relief (`SPECIMEN_SURFACE_RELIEF["bat-flower"]`).

## Limitations and evidence gaps

- Flower count (`4` open + `2` buds), bracteole count (`16`), leaf count (`5`), dimensions, colors, opening schedule, and wind/XPBD compliance parameters are authored artistic choices, not measured botanical averages or calibrated tissue tests.
- Reversible bloom from full flower back to bud is an interactive inspection control, not a biological reopening sequence.
- Underground cylindrical rhizomes, seed-bearing fleshy 6-ribbed berries, and self-pollination dynamics are outside this single-stage specimen study.
- Companion implementation details and check entry points live in [the specimen guide](../specimens/bat-flower.md).
