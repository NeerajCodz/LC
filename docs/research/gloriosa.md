# Gloriosa Lily — Gloriosa superba

Evidence reviewed 30 November 2026. This study models a single red-and-gold climbing flame-lily stem of _Gloriosa superba_ L. (`wfo-0000769245` in the pinned World Flora Online June 2026 release), rather than every color form, tuber polymorphism or cultivar across the genus.

## Botanical evidence

- [Kew Plants of the World Online](https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:535953-1) and [World Flora Online (`wfo-0000769245`)](https://list.worldfloraonline.org/wfo-0000769245) place _Gloriosa superba_ as an accepted herbaceous climber in family Colchicaceae (older floras such as Flora of China place it in Liliaceae).
- [SANBI PlantZAfrica](https://pza.sanbi.org/gloriosa-superba) and botanical flora accounts reviewed for this study describe solitary showy flowers borne on long nodding pedicels, with six free, strongly reflexed, wavy/crisped tepals that transition from yellow-green at the base to bright yellow and vivid scarlet or crimson.
- Six hypogynous stamens radiate outward around the inverted flower with slender filaments and prominent, outward-facing versatile dorsifixed anthers.
- The green superior three-locular ovary projects downward in the nodding floral posture, bearing a slender style bent sharply outward near a right angle and divided distally into three slender stigma branches.
- Glossy green sessile or short-petiolate lanceolate leaves taper into long caudate apices modified into coiling climbing tendrils.

## Construction and authored interpretation

- **Climbing shoot and support**: A single herbaceous stem (`stemLength: 1.85`) uses an authored `supportHeight` (`0.52`) beside a wooden support stake, keeping the lower shoot anchored while the upper shoot, tendril-tipped leaves and arching pedicel deform along the shared clamped bend curve.
- **Nodding floral orientation**: A curved axillary pedicel in cluster 0 meets cluster 1 collinearly, orienting the floral base downward and slightly forward toward the viewer so the three-lobed ovary, radiating stamens and angled style remain visible beneath the upward-sweeping tepals.
- **Six reflexed, crisped tepals**: Two alternating whorls of three `SpecimenSurface` shells (outer and inner) interpolate spine tangent angles from a closed six-ribbed lantern bud (`open = 0`) through a wide star (`open = 0.5`) to a sharply reflexed flame crown (`open = 1`). Basal claws, central midrib keels and multi-wave 3D crisped margin folds are modeled in geometry with positive thickness and matched bud normals.
- **Organs and foliage**: Three fused ovary lobes, an abruptly deflected trifid style, six spreading filaments with paired versatile anther thecae, and five alternate tendril-tipped blades with helical apical tendrils are modeled as real sealed geometry. Leaf counts, node angles, dimensions, pigments, opening delays and mechanical constants are authored artistic choices, not measured anatomical averages or calibrated material tests.
- **Pigmentation and surface optics**: `specimenTissueShader("gloriosa")` layers a lime-green claw base, golden-yellow lower band, bright golden crisped margin rims and fiery scarlet-crimson blade core with anti-aliased (`fwidth`) longitudinal ribs and micro-relief (`SPECIMEN_SURFACE_RELIEF.gloriosa`).

## Limitations and evidence gaps

- Reversible bloom from full flower back to bud is an interactive inspection control, not a biological reopening sequence.
- Tepal compliance, stem stiffness, damping and tendril curvature are authored parameters; no species-specific elastic or wind-tunnel constants were measured.
- Single-flower presentation omits multi-flower branching trusses, seed capsules and underground forked tubers.
- Companion implementation details and check entry points live in [the specimen guide](../specimens/gloriosa.md).
