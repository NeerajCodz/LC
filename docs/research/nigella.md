# Love-in-a-Mist — Nigella damascena

Evidence reviewed 30 November 2026. This study models a single sky-blue, single-flowered stem of _Nigella damascena_ L. (`wfo-0000380636` in the pinned World Flora Online June 2026 release), rather than white, pink, double-sepal cultivars or mature dry dehiscent seed pods.

## Botanical evidence

- [World Flora Online (`wfo-0000380636`)](https://list.worldfloraonline.org/wfo-0000380636) and Flora of North America / eFloras treatments reviewed for this study place _Nigella damascena_ L. (Sp. Pl. 1: 534, 1753) as an accepted annual herb in family Ranunculaceae.
- [NC State Extension Gardener Plant Toolbox](https://plants.ces.ncsu.edu/plants/nigella-damascena/) and botanical flora descriptions note an erect herbaceous stem (`10–75 cm`), alternate 2–3-pinnatisect cauline leaves divided into fine linear/filiform segments, and a tight terminal whorl of finely dissected involucral bracts curving up around and beyond the solitary flower.
- The perianth display consists of five (up to many in double cultivars) showy petaloid sepals, ovate-oblong with an acute apex and a slender basal claw about one-third the blade length, commonly sky-blue with deeper longitudinal venation.
- True petals are reduced to a ring of small, clawed, two-lipped (bilabiate) tubular nectar petals ("honey-leaves") hidden around the base of the stamens, with an adaxial hood-like upper scale, a bifid abaxial lower lip bearing dark nectar-guide bands, nectar pockets, and shiny yellowish-green pseudonectaries.
- Numerous stamens (`13+`, spiraled around the central gynoecium) bear slender filaments and oblong anthers.
- Unlike apocarpous buttercup relatives, the gynoecium consists of four to five (typically five) fused carpels forming an inflated, smooth, horned capsule crowned with five distinct erect-to-twisting styles.

## Construction and authored interpretation

- **Anchored stem and cauline foliage**: A single erect herbaceous stem (`stemLength: 1.85`, `stemRadius: 0.022`) curves cleanly into the receptacle anchor (`[0, -0.1, 0]`) while carrying six alternate 2–3-pinnatisect filiform cauline leaves built from sealed, morph-enabled organic tubes.
- **Starry clawed sepals and involucral mist**: Five flexible `SpecimenSurface` sepals (`nigellaSepal`) interpolate spine tangent angles smoothly from a five-ribbed pointed lantern bud (`open = 0`) through a deep star cup (`open = 0.5`) to a poised starry saucer (`open = 1`). Beneath them, five finely dissected involucral bracts (`SpecimenOrgan` axes, primary pinnae, and quality-scaled capillary forklets) embrace the bud like a green cage before flaring outward into an airy collar in bloom.
- **Two-lipped tubular nectar petals (nectaries)**: Eight instanced `SpecimenInstanceGroup` units form a ring around the stamen base, each pairing a periodic bilabiate tubular nectar cup (slender claw, swollen nectar pocket, inner adaxial hood, and bifid lower lip) with two raised chartreuse-yellow pseudonectary globules.
- **Spiraled stamens and horned 5-carpellate capsule**: Thirty golden-angle spiraled stamens (filaments and flattened oblong anthers) surround a periodic, five-lobed inflated gynoecium/capsule (`contactObstacle: true`) topped by a sealed crown cap and five long twisting styles tinged lavender-blue distally.
- **Pigmentation and surface optics**: `specimenTissueShader("nigella")` shades the sky-blue sepals with a pale sage-ivory claw base, light azure rim glow, and `fwidth`-antialiased longitudinal veins (`SPECIMEN_SURFACE_RELIEF.nigella`), while distinct `"inner"` and `"disc"` tissue branches color the nectaries (pale chartreuse claw, deep indigo eyebrow band, sky-blue lip tips) and five-sutured capsule crown.

## Limitations and evidence gaps

- Reversible bloom from open flower back to closed bud is an interactive inspection control, not a biological floral opening/closing or post-anthesis capsule inflation time-series.
- Organ counts (`5` sepals, `8` nectaries, `30` stamens, `5` carpels/styles, `5` involucral bracts, `6` cauline leaves), dimensions, pigment hex values, and XPBD/wind spring parameters are authored artistic choices rather than measured botanical population averages or calibrated elastic constants.
- Companion implementation details and check entry points live in [the specimen guide](../specimens/nigella.md).
