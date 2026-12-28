# Specimen metadata

Generated from tracked LC metadata. This is a source-only checkout view, not a download catalog.

## Separate inventories and evidence

Historical TAX-003 inventory summary (revision `a342126`): [`data/taxonomy/inventory-tax003-a342126.json`](../data/taxonomy/inventory-tax003-a342126.json). Current V1 tracking inventory: [`data/taxonomy/inventory.json`](../data/taxonomy/inventory.json).

| Record class                                   | Count   | Meaning                                                                                           |
| ---------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| Historical TAX-003 taxonomy targets            | 396,788 | World Flora Online edition 2026-06; targets, not implemented or downloadable specimens.           |
| Historical TAX-003 authored V1 locators        | 87      | Authoring labels and legacy entrypoints, not reviewed identities or released assets.              |
| Historical TAX-003 exact accepted-name matches | 83      | Name matches reported by the archived WFO inventory summary.                                      |
| Current V1 authored studies                    | 92      | Studies recorded in the tracking inventory, not a fresh locator or runtime read-back.             |
| Current V1 exact accepted-name matches         | 88      | Name matches reported by the current tracking inventory.                                          |
| Historical TAX-003 reviewed identity bindings  | 0       | Not supplied in the historical catalog. This is not a reviewed unresolved or conflicted identity. |
| Approved artifact records                      | 0       | Records supplied to this checkout projection only.                                                |

Exact accepted-name matches are not verified specimen identities. They do not establish anatomy, calibration, or release status.

The historical TAX-003 receipt records no verified published artifacts. No approved release manifest was supplied to this checkout view, so download availability, artifact filenames, versions, licenses, and sizes are not verified here.

The registry and release-candidate inventory were not checked. A zero local count does not establish global absence.

## Historical TAX-003 authored example: Rose

| Field                     | Source value   |
| ------------------------- | -------------- |
| Canonical authored slug   | `rose`         |
| Authored display name     | Rose           |
| Authored scientific label | Rosa × hybrida |
| Authored family label     | Rosaceae       |
| Reviewed identity binding | Not supplied   |

## Approval legend

These are independent definitions, not badges assigned by this page. Showing an authored row does not award the Authored approval.

| Label                 | Meaning                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------- |
| Target                | The taxon is listed, not implemented.                                                        |
| Draft                 | Geometry or materials are incomplete.                                                        |
| Authored              | The model is plausible and inferred parameters are documented.                               |
| Anatomically reviewed | Required anatomy was reviewed and limitations were recorded.                                 |
| Master validated      | The high-quality master passed the declared visual and geometry tests.                       |
| Runtime validated     | The published tier passed interaction, deformation, and performance tests.                   |
| Calibrated            | Measurements and conditions validate specified traits, not blanket scientific certification. |
| Deprecated            | An existing asset is retained for reproducibility, with a replacement linked.                |

## Capability evidence for Rose

| Capability | Approved artifact evidence in this checkout       |
| ---------- | ------------------------------------------------- |
| Master     | Not evidenced                                     |
| GLB        | Baseline: not evidenced. Enhanced: not evidenced. |
| USD        | Not evidenced                                     |
| React      | Not evidenced                                     |
| Bloom      | Not evidenced                                     |
| Wind       | Not evidenced                                     |
| Contact    | Not evidenced                                     |
| Wilting    | Not evidenced                                     |

Not evidenced does not mean unsupported. A static master does not validate lifecycle or physics.

Stills and video are noninteractive reference media. No media, format, importer, or runtime support is verified by this view.
