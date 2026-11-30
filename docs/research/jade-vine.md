# Jade Vine — Strongylodon macrobotrys

Evidence reviewed 30 November 2026. This study models a single supported climbing liana shoot and pendant turquoise-jade pseudoraceme of _Strongylodon macrobotrys_ A.Gray (`wfo-0000184741` in the pinned World Flora Online June 2026 release), rather than the full multi-meter conservatory canopy or every color/habitat variation.

## Botanical evidence

- [Kew Plants of the World Online](https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:519595-1) and [World Flora Online (`wfo-0000184741`)](https://list.worldfloraonline.org/wfo-0000184741) place _Strongylodon macrobotrys_ as an accepted woody climbing species in family Fabaceae (subfamily Papilionoideae), endemic to tropical rainforests of the Philippines.
- Botanical monographs and conservatory records reviewed for this study describe long pendant pseudoracemes hanging downward with clusters of large claw-shaped flowers (typically 7–13 cm long) carried on outward-projecting pedicels.
- Each zygomorphic papilionoid flower comprises a short campanulate calyx with five rounded/obtuse teeth (giving the genus _Strongylodon_, "round tooth", its name), an acute reflexed standard/banner with basal auricles, two conspicuously shorter lateral wing petals, and two elongated fused keel petals curving strongly upward into a prominent beak-like claw.
- Ten diadelphous stamens (nine united into a curved staminal sheath and one free vexillary stamen) and a curved style lie enclosed within the hollow keel, adapted for chiropterophily (bat pollination), where pollinator downward pressure on the keel exposes the pollen-bearing anthers and stigma.
- Foliage consists of alternate compound trifoliate leaves on curved petioles, each bearing three smooth, glossy green, entire oblong-ovate leaflets with acuminate tips.

## Construction and authored interpretation

- **Supported climbing shoot**: A counter-clockwise twining woody shoot (`stemLength: 3.05`) anchors below `supportHeight: 0.68` alongside a wooden support stake, while the upper free shoot and foliage follow the shared clamped bend curve.
- **Compound trifoliate foliage**: Four alternate leaf nodes along the shoot carry curved petioles branching into two lateral petiolules and a distal terminal petiolule, seating three sealed glossy green acuminate leaflets (`JADE_VINE_LEAFLET`) whose upper adaxial surfaces orient skyward under the shoot tilt.
- **Pendant hanging raceme and claw flowers**: Cluster 0 carries a downward-hanging raceme rachis and twelve attached pedicels ending exactly at nine mature flexible flowers (in three staggered nodal triads) and three younger terminal buds (`clusters 10–12`). Each flower has a reflexed banner, two short lateral wings, two paired upward-hooked beak-like keel halves, a periodic five-round-toothed campanulate calyx, nine united stamens, one free tenth stamen, and an included curved style.
- **Articulation and budgets**: Pressing or pulsing a flower depresses its `wing` and `keel` hinges around the calyx insertion via `SpecimenAssembly`'s articulation spring. Flexible cages use `1,179` desktop / `432` mobile nodes (`<= 2,048 / 512`), and distant overview geometry stays at `12,948` indexed inputs (`<= 13,500`) across `6` batched draw calls (`fine: true` keeps all 10 stamens in `high`/`ultra` while reducing distant overview stamen tessellation).
- **Pigmentation and tissue optics**: `PETAL_PALETTES["jade-vine"]` and `specimenTissueShader("jade-vine")` layer a pale seafoam-celadon base, vivid turquoise-jade body, aquamarine beak glow, a pale chartreuse-mint banner guide patch, and `fwidth`-antialiased venation and micro-relief (`SPECIMEN_SURFACE_RELIEF["jade-vine"]`) inside `"specimen-shared-tissue-v6"`.

## Limitations and evidence gaps

- Reversible opening/closing from full claw to bud is an interactive inspection control, not a biological reopening sequence.
- Flower counts per raceme (12 clusters instead of 75+ wild blossoms), stem dimensions, bloom delays, elastic compliance, damping, and optical scatter coefficients are authored choices rather than measured botanical or mechanical constants.
- Companion implementation details and check entry points live in [the specimen guide](../specimens/jade-vine.md).
