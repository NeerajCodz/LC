# MAT-001 · canonical tissue data contract (private candidate)

This is a **renderer-neutral contract and synthetic fixture**, not a measured botanical dataset, renderer implementation, production texture, calibrated optical model, or flower acceptance. It does not change the V1 viewer or claim that any of the 87 existing flowers has migrated. MAT-002 owns deterministic production maps; MAT-003 owns controlled optical comparisons. The LC release hold and source/asset rights checks still apply.

## Artifacts

- `tissue-schema.json`: immutable `lc.tissue/1` signature, 13 anatomical/optical groups and 19 typed fields. Every descriptor specifies type, units, encoding, coordinate domain, legal range, and applicable anatomical roles.
- `semantic-region-fixture.json`: 13 **authored synthetic** region/role/side records. Petal root/body/tip, basal mark, vein and nectar guide are separate regions. Petaloid sepal, calyx, stigma, pollen and leaf upper/lower have independent owners and colors. These values are invented only to exercise the contract and must not be treated as a rose dataset.
- `tier-mapping.json`: an exhaustive 19-field × three-tier representation/loss/fallback table for a Cycles material contract, a *proposed* LC Three.js/WebGL2 realtime adapter, and glTF 2.0 **core** PBR. The mapping describes capability, not implemented adapters or parity.
- `validate.mjs`: strict version/field/status/ownership/unit/value/tier checks plus a small deterministic synthetic RGB sampler for contract tests. It does not generate a texture or a material.
- `tests/material-tissue-contract.test.ts`: scoped positive and negative validation.

## Interpretation rules

A record must explicitly state every field. `known` requires a value, source and one of `measured`, `calibrated`, `source-backed`, `inferred`, `authored`, `approximate`; `unknown`, `unsupported`, and `not-applicable` require reasons and **must not carry values**. Thus known zero is not an unknown and an unsupported trait is not silently approximated. Physical-looking authored coefficients or IOR must say `effective-approximation`; the synthetic fixture leaves those inputs **unknown**. No source claim in the fixture is measured or calibrated.

All RGB triples are *linear RGB in sRGB primaries/D65* **effective proxies**, not reflectance or absorption spectra. An RGB absorption coefficient in `1/m` would be a channelwise fitted approximation; the schema does not turn an arbitrary shader gain into a physical coefficient. Thickness is in metres, trichome density in counts per square metre, and UV frequency in cycles per anatomical organ UV. Field ranges reject `NaN`, infinities and out-of-bounds values. The validator checks UV and range tuples by index, rejecting missing array elements; it pins each field’s domain, range, and applicable roles to independent `lc.tissue/1` constants rather than accepting caller-supplied descriptor changes under the same version. The schema specifies a numeric slot, not a validated measurement method. The viewer's lights, exposure, tone mapping, theme and camera are external to the tissue record.

`sampleAuthoredPigment` uses only the organ identity, anatomical role, surface side, seed and undeformed local `(u,v)` in `[0,1]`. Smooth seeded lattice noise is correlated across regions of the same organ/side, stable under record reordering, and independent of camera, world transform or theme. Region and side colors remain independently owned. If both the side color and base RGB are unknown, sampling returns `null`, never an invented zero or a neighbor's color. This sampling rule is a fixture demonstration, **not** MAT-002's map-production algorithm.

## Optical boundaries and tier losses

A front-lit surface has diffuse and specular contributions; absorption, internal subsurface scattering, diffuse tissue transmission and clear-media refraction are different phenomena. Beer–Lambert is at most an **absorption-only starting approximation along a stated homogeneous path**. Scattering and surface reflectance must be treated separately, and an eventual renderer must enforce plausible energy allocation. The contract alone does not prove conservation or an optical fit. Ordinary petals do not default to glass, alpha opacity, or arbitrary emission. Self-shadow needs appropriate geometry and renderer support; a field table does not guarantee it.

Cycles can potentially use the schema with geometry, maps and explicit material graphs, but no such graph is implemented here. The proposed realtime adapter needs a custom shader for thickness-weighted diffuse transmission, self-shadow and tissue response; the V1 shader is not proof of schema parity. glTF core can carry base color, roughness and normal textures but has **no core SSS, independent front/back color in a single primitive, or physical tissue-absorption slot**. `doubleSided` does not supply a second color. Splitting oriented primitives can preserve different side colors. `KHR_materials_ior`, `KHR_materials_clearcoat` and `KHR_materials_volume` are optional extensions, **not assumed** in this core mapping. An opaque fallback must state exactly which optical behavior was lost. Geometry/map prerequisites are listed per field.

These mappings were checked against the [Blender 4.3 Principled BSDF manual](https://docs.blender.org/manual/en/4.3/render/shader_nodes/shader/principled.html), the [Khronos glTF 2.0 specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html), and the [Khronos volume extension](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_volume). They are capability descriptions, not deployment results.

## Baseline and verification

The existing `lib/flowers/palettes.ts`, `lib/three/materials.ts`, `lib/three/specimenMaterials.ts`, `lib/three/specimenTissue.ts`, and `tests/specimen-tissue.test.ts` remain V1 comparison fixtures. V1 palette values and `TISSUE_RESPONSE` are authored, not botanical measurements. No current value was imported into this synthetic contract. No workspace, app, renderer or package file was changed.

Run the focused contract check from the repo root:

```sh
node --experimental-strip-types --test tests/material-tissue-contract.test.ts
```

The root `pnpm test` includes this `.test.ts` file when dependencies are installed; it is not a substitute for MAT-003 visual/optical verification. An independent review should inspect all 19 mappings, strict negative cases, authored-only fixture claims and the privacy/release gate before any PR merge or issue closure.
