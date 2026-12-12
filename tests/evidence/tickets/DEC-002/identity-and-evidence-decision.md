# DEC-002 · Identity and evidence in LC V2

**Owner-approved policy.** NeerajCodz approved the [original decision record](https://github.com/NeerajCodz/LC/blob/735e106c0383d36c0fe98ae2ae90a6f6f2b0a922/tests/evidence/tickets/DEC-002/identity-and-evidence-decision.md) as written on 2026-12-11 (IST). Refs [#57](https://github.com/NeerajCodz/LC/issues/57); decision 26.4#03 / ADR-010. [QA-M0 #147](https://github.com/NeerajCodz/LC/issues/147) is complete; its [immutable signoff receipt](https://github.com/NeerajCodz/LC/blob/a84f5960d7a64414edf7478a1e7d09a24d7b1bf8/tests/evidence/gates/QA-M0/signoff.json) accepts baseline-evidence sufficiency only. This decision is not a schema, a taxonomic revision, a publication permission, or a claim that any asset was captured or released. TAX-001 may encode the rules only after acceptance.

## What a record identifies

| Role | Meaning and links |
|---|---|
| Taxon concept | A name as treated by a specified authority in a specified release. Retain its source-local identifier, rank, treatment and source version; a name string alone is not the key. |
| LC specimen | A versioned authored botanical study. It can refer to zero or more candidate concepts, with the confidence and scope of each link explicit. Its stable slug preserves product links, not biological identity. |
| Cultivar or botanical variety | Retain the designation and its kind separately: a cultivar is a cultivated selection, not the botanical rank of variety. Link only with evidence for that specific designation; an ornamental form need not have either. |
| Bounded variant | A permitted change to an authored study (for example, a documented range of pose). Record its parent, varied traits and bounds. A random seed is not a cultivar, accession or individual. |
| Observed individual | The particular plant or accession actually observed, linked to observation, source and conditions when known. An authored composite does not acquire an individual ID. |
| Compiled asset | One derived artifact of a specimen revision and build profile. Track its revision, inputs and integrity separately; exporting two formats does not create two taxa. |
| Taxonomy target | An inventory candidate for future coverage. It can exist without any LC study or file. Mark implementation, validation and download availability separately and only with evidence. |

## How much a reference can support

Grade each *claim and source pairing*, not an entire specimen. Strong evidence for one feature does not upgrade unrelated fields.

| Grade | Permitted use | Limit or required evidence |
|---|---|---|
| E0 | Inspiration or composition ideas | No evidentiary assertion about anatomy, identity or measurement. |
| E1 | Explicit qualitative description of organs, attachment or arrangement | Cite the description and its scope. No physical measurement follows from a descriptive adjective. |
| E2 | Shape, proportions or visible variation in uncalibrated views | Perspective and lighting remain uncontrolled; do not report exact physical dimensions, measured color, tissue properties or taxonomic identification from an image. |
| E3 | Scale **or** appearance for which calibration is demonstrated | Retain calibration target/reference, method, units or color space, capture conditions and uncertainty. A ruler does not calibrate color, and a color chart does not calibrate depth. |
| E4 | Tissue or microstructure measurement within sampled material | Require instrument and settings, specimen/organ and sampling protocol, units, repeatability and uncertainty. Do not generalize one measurement to a population. |

## Trait ledger: single-form Tuberose example

Source baseline: [Tuberose dossier, frozen revision](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/docs/research/tuberose.md). Grades describe evidence capability; statuses below state how a particular value entered LC.

| Status | Field and disposition |
|---|---|
| **Source-backed** | Stamen attachment: high inside the tube, supported qualitatively (E1) by the [Flora of Pakistan account](https://www.efloras.org/florataxon.aspx?flora_id=5&taxon_id=200028073), as cited in the dossier. No attachment height in millimetres is asserted. |
| **Authored** | Five basal strap leaves are a composition choice recorded in the dossier, not a count measured on an individual. Authored pigments, organ dimensions, pair spacing and elastic response remain authored even when a simulation is repeatable. |
| **Inferred** | The dossier suggests that tube curvature can produce slight bilateral form. Keep this interpretation conditional and attributed; it is not a measured symmetry index. |
| **Unknown** | Absolute petal-wall thickness for the depicted individual: no calibrated measurement supplied. Leave value, units of observation, uncertainty and individual identifier unset; do not infer a value from mesh coordinates. |
| **Measured** | No measured tissue value is claimed in this example. To use this status, attach the observation and protocol, instrument/calibration appropriate to the trait, units, scope and uncertainty. A renderer benchmark measures the software, not the plant. |

## Exception handling

| Case | Retain | Withhold until reviewed |
|---|---|---|
| Rose and Lily | The existing ornamental study and each original route. The [baseline notes](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/docs/botanical-references.md) flag both for identity clarification. | An exact species, cultivar or variety inferred from a slug, appearance or common name. |
| Tuberose | The [June 2026 WFO inventory release](https://zenodo.org/records/20782718) candidate `wfo-0001425429` under *Agave amica*, alongside the [POWO record](https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:318009-2/general-information) treated in the dossier's October 13, 2026 review as accepting *Polianthes tuberosa* with *A. amica* as a synonym. Preserve release/review date, exact source IDs, names and the disagreement; these are historical source treatments, not a fresh backbone reconciliation. | A universal direction of synonymy, or an automatic overwrite of the pinned record. |
| Uncalibrated photo or authored mesh | The source, its conditions if known, visible feature, and explicit limits. A preview can still be rendered. | Millimetres, colorimetry or tissue parameters absent the appropriate calibration. |
| Source absent or conflicting | Record unresolved status per trait/link, candidate sources, competing interpretations and the evidence needed for the owner to revisit it. | Only the affected assertion; no invented fallback ID, zero value, citation or automatic promotion to complete. |

**Review handoff:** Verify that an unresolved Rose or Lily still resolves by its old slug; that both Tuberose treatments remain queryable as separate dated assertions; and that an uncalibrated image cannot promote authored thickness to measured. These are proposed downstream checks, not runtime checks performed by this document. Keep #57 open until independent review accepts the decision record and it is merged.
