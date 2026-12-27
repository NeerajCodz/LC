# Rose · neutral design study

This is a new, procedural double garden rose. It is not the web specimen,
a port of its assets, an accepted master, or a catalog or SDK release. The
species directory is not a registered workspace. Nothing here changes the
running application.

## Evaluate

From the repository root, using Node 24:

```sh
node --test tests/species/rose.test.mjs
node --input-type=module -e "import {evaluateRose} from './packages/species/src/rose/index.mjs'; const {meshes, graph} = evaluateRose({bloom: 0.5}); console.log(meshes.length, graph.nodes.length)"
```

The result is an in-memory sample. Its **only supported seed is 1234** and its
three discrete pose keys are `0`, `0.5`, and `1` (default). They describe
authored opening, not biological time or linear interpolation weights. Other
values are rejected. Each invocation owns its own mutable output arrays.

The six nested petal groups contain 7, 8, 7, 8, 7 and 5 petals. The five
sepals also deform. The stem, structural collar, three compound leaf axes
and fifteen leaflets remain stationary. Each of the 67 graph nodes has a
stable authored ID, separate from its role and array index.

Coordinates are right-handed, Y up, +Z front. The world origin is the cut
base of the stem, not a modeled root system. The crown base is 0.238 authored
metres above it. Mesh positions are already in that frame. For local placement,
subtract the organ's world anchor first and then apply its parent-local graph
frame. The tilted head axis is already baked into the geometry. Do not apply
it a second time.

Each mesh supplies flat float32 positions, unit normals and UV pairs, optional
linear RGB triples, uint32 counterclockwise triangle indices and world bounds.
The graph is plain data for the provisional core parser. The standalone test
uses the real parser and checks topology, directed edge pairing, positive signed
volume, corner normals, opposing petal and sepal skin distances, graph anchors,
same-runtime determinism and isolation between calls.

## Edit in Blender

The [local Blender workflow](../../../../pipelines/blender/README.md) builds
separate editable bud, half-open, and open `.blend` files from this authored
geometry, then reopens and checks each file against its neutral input. It
also provides CPU Cycles review views without changing the asset. These are
static study files, not a signed-off master or a new source of specimen data.

## Evidence limits

The shape, opening, millimetre-scale thickness and surface parameters are
artist-authored, not measurements. There is no named cultivar, verified taxon,
voucher or source photograph. Reproductive structures are not modeled; their
biological status is unknown. The collar is a mechanical junction, not an ovary.

Sealed edge pairs do **not** mean collision-free anatomy. Separate petals and
sepals intersect. Intermediate poses can exhibit reversed corner normals.
Rim and cap UVs include zero-area faces at all three poses; tube UVs wrap.
Tangents, GLB export, morph-normal interpolation, optics, multi-view realism
and V1 parity are not validated. The existing catalog and completion gates
remain unchanged.

## Source scope

The files in this change are original LC procedural code, checks and notes:

| File                          | Scope                                                         |
| ----------------------------- | ------------------------------------------------------------- |
| `head.mjs`                    | Authored head surfaces, shell construction and pose controls. |
| `vegetation.mjs`              | Authored stem, compound foliage and linear color functions.   |
| `graph.mjs`                   | Authored identities, hierarchy and attachment mapping.        |
| `index.mjs`                   | Sample assembly, bounds and surface parameters.               |
| `tests/species/rose.test.mjs` | Original checks against the existing LC core parser.          |
| This README                   | Authored usage and limitations.                               |

No historical mesh, third-party model, capture, reference copy, texture,
dataset, precomputed buffer or generated output is included. The high-level
organ counts are a design target, not a claim of equivalence. See
[ADR-015](../../../../tests/evidence/tickets/DEC-004/rights-policy-decision.md).
The LC-owned code policy does not grant separate rights to definitions,
models, exports or other generated assets. Their release remains on hold.
