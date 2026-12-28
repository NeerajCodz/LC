# MAT-002 · CPU tissue maps

This is the **synthetic CPU reference and offline writer**, with a separate draft Three.js texture adapter. It uses all 13 authored MAT-001 records across eight organ sides. It does not replace the viewer atlas, claim optical calibration or classify any flower as migrated. Physical inputs, Blender projection, GPU comparison and publication require their own evidence. No generated map is included here. The package scope and release hold do not change.

## Reproduce privately

Use Node 24 (tested with 24.24.0) at the repository root. Pass a **new**, private directory outside the repository. The writer does not need dependencies, a browser, or an available renderer. A partial or failed run must be discarded, not reused.

```sh
case_dir=$(mktemp -d)
recipe=tests/evidence/tickets/MAT-002/recipe.json
node scripts/tissue-maps.mjs "$recipe" "$case_dir/a"
node scripts/tissue-maps.mjs "$recipe" "$case_dir/b"
diff -qr "$case_dir/a" "$case_dir/b"
node -e 'const r=JSON.parse(require("node:fs").readFileSync(process.argv[1])); console.log(JSON.stringify({...r,seed:1235}))' "$recipe" > "$case_dir/other.json"
node scripts/tissue-maps.mjs "$case_dir/other.json" "$case_dir/c"
node --test tests/material-tissue-maps.test.ts
```

The Node bridge in `scripts/tissue-maps.mjs` pins MAT-001 source digests, validates the full `lc.tissue/1` fixture and delegates to `packages/materials/src/tissue-field.mts`. The private field is not a new workspace, app dependency, or published entry point. It takes validated records only. The writer receives a JSON recipe rather than arbitrary tissue values. Its `generateTissueMaps(recipe, {tileWidth, tileHeight})` interface returns a frozen manifest and `copy(channel, mip = 0)` for independent byte ownership. Changes to returned bytes cannot alter another copy. `writeTissueMaps(recipe, directory)` writes channel files exclusively, then `manifest.json` last. `verifyTissueMaps(manifest, read)` replays the normalized recipe and compares descriptors, file identities and SHA-256 before accepting bytes from `read(channel, mip)`. Replay checks consistency, not external authenticity.

## Inputs, coordinates and filtering

- Recipe `lc.tissue.cpu/1` selects `petal-upper`, `petal-lower`, `petaloid-sepal-upper`, `calyx-upper`, `stigma-none`, `pollen-none`, `leaf-upper` or `leaf-lower`. Each retains the applicable 19-field records including source, side and reasons for unknown or unsupported values. The named subregions are authored rectangles, not segmentation from photos or measurements.
- `extentMeters` and `featureMeters` are declared synthetic design scales. The minimum on each axis is ceil(extent × samples per feature / feature size), with two samples for preview or four for reference. The example requires at least 24×46 and uses 31×53 to exercise odd edges. This is a target frequency scale, **not** proof of resolving narrow anatomical marks. Axes and tile extents are positive integers up to 65,536 and the combined uncompressed mip payload must fit 256 MiB. Tiling changes traversal only, not global coordinates or the memory budget. A tile is not a repeated UV chart.
- U runs across each undeformed side, V from base to tip. Retain UVs under deformation. The origin is the lower UV edge, rows increase in V, wrap is clamp-to-edge; texel centers are `((x+.5)/width,(y+.5)/height)`. Each footprint is integrated, not point-sampled. Half-open region rectangles partition the chart. Mip axes floor-halve to one. Every level re-integrates the original chart, including the full area of odd edge rows and columns.
- A stable JSON tuple of recipe version, organ, role, side and source seed is mixed with FNV-1a over UTF-16 code units, then XORed with the unsigned 32-bit variant. The smooth value lattice uses the authored cycles per anatomical UV, shared across regions. Integrate separable cubic weights exactly per lattice cell using Simpson averages, before rounding. For a linear side color (base color if needed) component c, modulation is c + min(c, 1−c) × amplitude × signed noise, bounded in gamut. Unresolved variation stays unmodulated; a new seed does not invent data on such surfaces.
- One linear coverage map per ID preserves named fractions. The narrow vein covers 5/8192 of the chart at every level within absolute mean error 1e−9, including 1×1. `regionId` uses the largest stored fraction, ties to the smallest ID. **ID-only consumers lose subdominant regions**; use the fraction maps to retain them.

## Decode and limitations

The manifest records the source revision of the inputs, separate writer and evaluator SHA-256s, recipe, namespace, intervals, channels, level sizes, byte counts and hashes. Files are tightly packed interleaved components per texel, with one raw file per channel and level. Float and integer multibyte values are little-endian.

| Plane | Encoding and meaning |
| --- | --- |
| pigment | Scene-linear RGB proxy in sRGB primaries/D65, float32, [0,1], no alpha. |
| pigmentSrgb | Optional UNORM8 derivative of each linear level. Piecewise sRGB transfer then nearest byte. Decode before filtering; never use it for data. |
| roughness | Linear float32 perceptual roughness, not squared microfacet alpha. |
| mask-ID / regionId | Linear float32 area fraction / uint16 ID. Never gamma-transform or interpolate integer labels. |
| Optional normalTS | Unit float32 XYZ tangent vector in [−1,1], +Y convention, outward +Z. |
| Optional displacementMeters / thicknessMeters | Float64 metres; signed along +N relative to zero ([−.01,.01]) / nonnegative path length ([0,.1]). Neither is opacity. |
| Optional opacity, transmission, metallic, sheen, coat, ao | Separate linear float32 weights in [0,1]; opacity is straight, zero metallic denotes dielectric, AO of one denotes unoccluded. No lightmaps. |

The optional `probes` in the sample exercise **transport encodings only**. They are explicit constant synthetic values, not inferred surface properties or optical results. Use `probes: {}` to omit every probe. They never replace unknown MAT-001 fields. No measured normal, thickness, transmission or refractive index is implied. The GPU status stays `not-run`: any future identical-grid, uncompressed comparison must separately check absolute per-component differences (1e−6 linear, 1e−9 m, one sRGB code, exact IDs).

## Draft Three.js adapter

`acquireTissueMapTexture(renderer, maps, plane)` in `packages/three/src/materials/tissue-map-resources.mts` uploads one plane with its authored mip chain. A renderer shares one texture for the same CPU bundle object and plane while leases are outstanding. Another renderer gets its own texture and upload bytes. Call `release()` on each lease before disposing its renderer. Do not use that texture on another renderer or mutate, clone, or dispose it yourself. If a new upload fails, no lease is created; the CPU bundle remains usable and the upload can be retried. New uploads check the WebGL error flag before and after upload; a pending error is consumed and reported before any allocation.

The adapter tags only the display derivative as sRGB. Linear pigment keeps its linear-sRGB tag; data textures have no color transfer. RGB and signed normal vectors use RGBA storage with opaque padding, not material alpha. Scalar float32 data use red float storage, and `regionId` uses unsigned integer red storage and needs an integer sampler. Float32 planes and IDs use nearest texel and mip sampling; no float filtering extension or driver-generated mip chain is required. The float64 metre planes remain CPU-only rather than losing precision.

With the repository dependencies installed, run the adapter and CPU tests together:

```sh
node --import tsx --test --test-concurrency=1 tests/tissue-map-resources.test.ts tests/material-tissue-maps.test.ts
```

The adapter tests use actual Three `DataTexture` objects with an instrumented upload boundary in Node. They exercise lease ownership, upload errors and format selection. They do not open a browser or a WebGL context.

## Opt-in WebGL lifetime replay

From the repository root, use Node 24 and the repository's lockfile-installed dependencies (Three `0.185.0` and Playwright `1.65.0-alpha-2026-10-08`). Install the matching Chromium and WebKit binaries if needed, then run:

```sh
corepack pnpm@10.28.2 exec playwright install chromium webkit
node tests/evidence/tickets/MAT-002/verify-webgl.mjs
```

The replay is outside the normal unit and browser test globs. It generates the checked-in recipe in memory with the Node writer, strips only TypeScript types from the authored adapter, and loads the adapter and installed Three modules in fresh headless browsers. Playwright fulfills a fixed set of in-memory routes at a synthetic origin and aborts other requests. No app server, external page, private asset, or generated map file is needed. The host must support WebGL2 and `WEBGL_lose_context` in both browsers; the browser may use a software backend.

In each browser, the replay requires 17 supported planes to allocate actual WebGL textures in each of two Three renderers. It checks that leases on one renderer share an allocation, releasing all of one renderer's leases leaves the other's textures live, and final release leaves no live tissue textures in either context. Both float64 metre planes must reject upload on a live renderer. The replay then induces loss on the already-released context, checks that this context rejects acquisition while the other remains live, and verifies that the float64 CPU bytes remain unchanged. Both browser runs must succeed for the command to print a JSON report with versions, input hashes and per-context texture counts. A missing capability or failed assertion exits nonzero rather than reporting a pass.

This is browser resource plumbing only. It does not test texture sampling or rendered pixels, optical calibration, the viewer's CPU fallback, context restoration, CPU/GPU bake parity, or production app integration. The replay source is not a recorded browser result.

## Receipts and verification scope

- `cpu-field-hashes.json`: two equal runs and one reseed, 19 channels × six levels, 114 planes, 208,162 bytes each. Only pigment and its optional derivative vary. Quantization can hide a small change, as it does in the last display mip. Source digest changes intentionally invalidate manifest pins; regenerate and review, do not silently relax tests.
- `legacy-field-diff.json`: 12 exact size/hash pairs from the untouched V1 fallback. Its 1–1024 square domain, offset 93 and opaque RGBA8 noise are a separate baseline, **not** V2 color or a GPU oracle.
- `tests/material-tissue-maps.test.ts` checks these receipts, schema identities, closed input ranges, precision, sRGB/data separation, tiny masks, repeat and tile invariance, copy isolation, altered metadata/bytes, a fresh Node process with browser globals and external modules forbidden, and refusal to overwrite output. Full repository integration remains separate from both the CPU checks and the opt-in WebGL replay.
