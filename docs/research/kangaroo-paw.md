# Red Kangaroo Paw — Anigozanthos manglesii

Evidence reviewed 30 November 2026. This study models a single red-and-green plant of _Anigozanthos manglesii_ D.Don (`wfo-0000340100` in the pinned World Flora Online June 2026 release), rather than every regional subspecies (such as _subsp. quadrans_) or horticultural hybrid across the genus.

## Botanical evidence

- [World Flora Online (`wfo-0000340100`)](https://list.worldfloraonline.org/wfo-0000340100) and Western Australian Herbarium FloraBase treatments place _Anigozanthos manglesii_ in family Haemodoraceae, endemic to sandy plains and open forests of southwestern Australia.
- Flora descriptions (FloraBase, Flora of Australia / Atlas of Living Australia, and the Australian Native Plants Society) characterize _A. manglesii_ as a rhizomatous perennial herb with glabrous, linear, strap-like basal leaves arranged in an equitant two-ranked fan.
- An upright scape densely clad in velvety, branched crimson-red hairs rises from the basal fan and bears a terminal one-sided raceme (sometimes forked/branched in northern or robust plants), with individual floral bracts subtending short red pedicels (8–14 mm) and flowers opening sequentially from the base upward.
- Each zygomorphic tubular flower has a swollen crimson inferior ovary base clothed in dense branched woolly hairs, transitioning abruptly into a curved emerald-green tomentose perianth tube split longitudinally down the ventral side and terminating in six pointed, recurved claw-like tepal lobes.
- Six epitepalous stamens with basifixed linear yellow anthers are aligned along the open split throat beneath the reflexed tepals alongside a long filiform green style with a small entire stigma.

## Construction and authored interpretation

- **Equitant basal leaf fan**: Eight smooth sword-like strap blades (`KANGAROO_PAW_LEAF`) with V-channeled sheathing bases fan out in two opposing ranks (`KANGAROO_PAW_LEAF_POSES`) from the base of the scape (`stemLength: 1.95`), using `parallel` venation and subtle underside roughness variation.
- **Branched velvety crimson scape and pedicels**: The crimson scape branches at the apex (`cluster: 0`) into two raceme forks carrying seven sequential flowers/buds (five mature/opening flowers and two terminal developing crimson buds) on curved crimson pedicels subtended by small floral bracts.
- **Split six-lobed curved perianths**: Each flower uses one continuous, sealed non-periodic `SpecimenSurface` (`kangarooPawPerianth`) that starts as a slender arched bud, swells around its crimson inferior ovary base, splits open along the ventral suture (`u = 0` and `u = 1`) as it blooms, and flares into six reflexed claw-like tepal lobes while keeping the two terminal buds closed.
- **Reproductive organs**: Inside and beneath each split tube sit a crimson inferior ovary core, six exserted filaments tipped with linear basifixed golden-yellow anthers arranged in an arc, and a long green style projecting beyond the anther row. All organ counts, branch angles, dimensions, opening delays and spring constants are authored choices rather than measured averages.
- **Pigmentation and velvety pubescence**: `specimenTissueShader("kangaroo-paw")` renders on the shared `"specimen-shared-tissue-v6"` program, layering the crimson ovary base (`uPigmentRoot`) into the emerald tube (`uPigmentBody`) and brighter green claw tips (`uPigmentTip`)—with an extended crimson lower zone (`tissue: "guide"`) on the developing terminal buds—contrasting with the smoother chartreuse inner tube lining (`vTissueSide < 0`), with `fwidth`-antialiased longitudinal ribs, woolly hair-tuft shading and normal micro-relief (`SPECIMEN_SURFACE_RELIEF["kangaroo-paw"]`, `TISSUE_RESPONSE["kangaroo-paw"]`).

## Limitations and evidence gaps

- Reversible bloom from full flower back to closed bud is an interactive inspection control rather than biological reopening.
- Perianth compliance (`0.000034`), shape compliance (`0.00032`), stem wind stiffness and damping are authored motion cues; no measured elastic or wind-tunnel data were obtained for _A. manglesii_.
- Branched woolly hairs are approximated optically by high roughness, elevated sheen and anti-aliased shader surface detail rather than thousands of explicit hair polygons.
- Companion implementation details and check entry points live in [the specimen guide](../specimens/kangaroo-paw.md).
