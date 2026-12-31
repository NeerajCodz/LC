# Reading specimen metadata

Use this guide to tell a taxonomy target, an authored study and a published artifact apart. It explains how to read the source records rather than listing downloads.

## What each record establishes

- **Taxonomy target**: A taxon in the [global flower inventory](FLOWERS.md), drawn from World Flora Online. A listing does not establish that Living Colors has modeled the taxon.
- **Authored study**: A source catalog entry with a locator and authoring labels. Neither the locator nor an exact name match verifies the specimen’s taxonomic identity, anatomy or calibration.
- **Published artifact**: A specific release backed by an approved manifest. Without that evidence, withhold download links, filenames, versions, licenses, hashes and file sizes.

The historical [TAX-003 catalog status matrix](../tests/evidence/tickets/TAX-003/catalog-status-matrix.json) records 87 authored V1 locators. The [inventory at that revision](https://github.com/NeerajCodz/LC/blob/a342126c49663f260c78660d6eac715aa2e1c47b/data/taxonomy/inventory.json) records 83 exact accepted-name matches, not 83 reviewed identities. Use the [current V1 tracking inventory](../data/taxonomy/inventory.json) for study and match counts. TAX-003 verified no published artifacts in that historical review; it did not establish availability elsewhere.

The [authored catalog](../packages/taxonomy/src/generated/authored-catalog.ts) lists `rose` as Rose, with the scientific label *Rosa × hybrida* and family Rosaceae. TAX-003 did not supply a reviewed identity binding for Rose. That absence is not a review finding that its identity is unresolved or conflicted.

## What the approval labels mean

The [project’s approval labels](https://github.com/NeerajCodz/LC/issues/65) describe distinct kinds of evidence. This guide does not assign them: an authored catalog entry alone does not confer the Authored label.

| Label | Meaning |
| --- | --- |
| Target | The inventory lists the taxon, but Living Colors has not implemented it. |
| Draft | Geometry or materials are incomplete. |
| Authored | The model is plausible and its inferred parameters are documented. |
| Anatomically reviewed | The review covers the required anatomy and records its limitations. |
| Master validated | The high-quality master passed the declared visual and geometry tests. |
| Runtime validated | The published tier passed interaction, deformation and performance tests. |
| Calibrated | Specified measurements and conditions validate particular traits without conferring blanket scientific certification. |
| Deprecated | The project retains the asset for reproducibility and links to its replacement. |

## What supports a capability claim

Track each capability independently: master, binary glTF (GLB), Universal Scene Description (USD), React, bloom, wind, contact and wilting. Check baseline and enhanced GLB separately. An approval label does not establish every capability, and a static master does not validate lifecycle behavior or physics.

This guide does not verify format, importer or runtime support for Rose. Missing evidence does not mean a capability is unsupported. Label stills and video as noninteractive reference media, separate from interactive 3D; they do not demonstrate runtime behavior.
