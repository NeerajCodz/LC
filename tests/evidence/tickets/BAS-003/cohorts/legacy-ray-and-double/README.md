# BAS-003 · Five legacy whorl species (partial evidence)
This CPU receipt covers **43 shared layer meshes**, not 43 individual petals or five full plants. Marigold has 11 layers; dahlia 13; chrysanthemum 14. Daisy has 23 + 17 instances of two meshes. Sunflower has 24 + 21 + 14 instances of three meshes; the short third layer has the fixed green material override `#445c26`. Instance counts describe source configuration; per-instance placement, tint and animation are not sampled.

The five exported FlowerStructure definitions use FlowerPlant's single fallback blossom at the origin. FlowerPlant passes the high default quality and the species hash + 127 × layer index + 721 × blossom index to PetalWhorl. The latter creates one indexed geometry from the profile and seed; separate seeded instance transforms are **not** separate generated geometry. This is the high-quality path only. Source SHA-256 values identify the production wiring, shape inputs, generator and lockfile; the frozen Git commit pins transitive source files.

## Reproduce
Install frozen-lockfile dependencies in a clean checkout at the receipt's frozen commit. Set D to the absolute directory containing this README in the migration checkout. From the frozen checkout:
```sh
node --import tsx "$D/capture.cjs" | cmp - "$D/receipt.json"
```
Two separate Node processes produced byte-identical receipts (SHA-256 `958ef71de916f0f27018f57301ce499a00e2bac58da90771e5a53d35ff0bab3f`). Little-endian host; Three 0.185.0 and tsx 4.23.13. All arrays were finite, with the expected vertex counts. Every triangle had three distinct in-range indices. Each layer records a source profile digest, counts, index digest, and digests of sorted named attribute/morph descriptors (typed-array type, item size, count and SHA-256 of raw bytes). Stage digests are object-space XYZ in vertex order as little-endian float64 at absolute morph weights 1, 0.5, 0 (folded, half blended, open). They are not chronological plant states.

No center, stem, foliage, full assembled plant, material appearance, motion, rendered image, GPU path, or performance result is asserted. This does not close #16.
