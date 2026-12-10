# Binary triangle runtime preview

Refs #52. This is an **opt-in, provisional implementation** of the synthetic
subset reviewed in [#588](https://github.com/NeerajCodz/LC/pull/588), pinned to
`30b15c8dec81d0e66ad235ef8f84891fd41cd277`. It is not the complete CORE-002
scene/material/motion IR, a serializer, a migration, a public ABI or an approved
workspace package. No existing application import or root package configuration
changes. The broader issue and its dependency gates remain open.

The reviewed graph preview [#598](https://github.com/NeerajCodz/LC/pull/598) at
`030620a04677d6ab292a7e27448a9ab51fccad8c` is a **provisional reference**, not a
runtime dependency. Both previews refer to CORE-001 draft #581 at
`e65e89348d022281d7c821a9030f7ca08f14e9ef`. The descriptor's original source pin
is preserved. No mapping to that graph API or joint graph/mesh contract is claimed.

## Use

With Node 24's native TypeScript support, import this source file directly:

```ts
import { readBinaryTriangleSnapshot } from "./packages/core/src/binary/index.mts";

const snapshot = await readBinaryTriangleSnapshot(descriptorText, bytes);
const vertex = snapshot.getVertex(0); // frozen position, normal and UV tuples
const triangle = snapshot.getTriangle(0); // frozen vertex-index tuple
```

The standalone build emits `index.mjs` and `index.d.mts`; there is no public
package name or root export map. The runtime has no imports or renderer/library
dependencies. It requires standard Web Crypto SHA-256 (Node 24 or a secure web
context). The emitted module is tested outside the repository without a
`node_modules` directory. A browser build or browser execution is not asserted.

`readBinaryTriangleSnapshot(json, bytes)` rejects with
`BinarySnapshotValidationError`, exposing a stable category `code`, a field/index
`path`, and an explanation. A failure never returns a partially usable snapshot.
No descriptor paths are opened, no network is used, and no executable authoring
callbacks or object getters are evaluated from the JSON input.

## Supported contract and limits

- The exact `lc-core002-draft-mesh/1` synthetic evaluated-snapshot envelope, opaque
  IDs, explicit source/algorithm pins, right-handed +Y-up/+Z-front coordinates,
  column-major identity source transform, and static lifecycle.
- Lengths explicitly constructed in meters for a **synthetic test input**, never
  claimed to be measured flower dimensions. Unknown legacy scale is rejected.
- Little-endian float32 position/normal/UV attributes and uint16 indices. Aligned,
  dense interleaved or planar layouts work; storage overlap and undeclared padding
  or trailing bytes fail. This is narrower than a general-purpose binary format.
- Raw descriptor: 1–65,536 UTF-16 code units. Payload: 1–1,048,576 bytes. Vertices:
  3–10,000. Indices: 3–30,000 and divisible by three. These are preview safety
  bounds, not future SDK capacity promises. All layout arithmetic is bounded
  before reading the buffer.
- Finite positions/normals/UVs, valid indices, normals of unit length within
  `1e-6`, exact bounds of the decoded float32 positions, and CCW winding agreeing
  with every incident vertex normal. Cross-product magnitude at most `1e-12`
  square meters counts as degenerate. Such triangles are rejected unless
  explicitly allowed; allowed triangles are preserved and counted, not repaired.
- SHA-256 covers exactly the supplied view. A matching digest establishes content
  consistency, not authenticity or trust in the producer.

Numeric validation uses the **parsed binary64 value**, matching the corrected
#588 Node/Python contract. `3`, `3.0`, `3e0` and a token that rounds to `3` mean the
same value; decimal lexical precision is not promised. Booleans/strings/null,
fractional layout values and unsafe or out-of-budget counts fail. Raw-text parity
tests pass the same original JSON to all three readers without numeric
reserialization. Standard JSON parsing semantics apply, including last-value
handling for repeated object keys. Unknown fields are rejected, not discarded.

The input byte view is privately copied **before the first await**. Subsequent
caller mutation cannot change the checksum or decoded result. Shared buffers,
detached views, proxy views and over-budget input fail. The byte storage is never
exposed: descriptor metadata is deeply frozen; bounded accessors return fresh,
frozen tuples. A snapshot can be garbage-collected normally; no disposal hook or
external resource is required.

## Reproduce

From the repository root, using the existing frozen dependencies, Node 24.22.3,
TypeScript 7.0.2 and Python 3.12.16:

```sh
node packages/core/tests/binary-preview/verify.mjs
node node_modules/@typescript/native/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js packages/core/src/binary packages/core/tests/binary-preview
```

The verifier runs the source suite, type-level consumer assertions, a standalone
build without ambient dependency types, an isolated consumer of the emitted
declarations, and the same suite against emitted JS in a private temporary
directory. It removes only its own temporary output.
Tests are intentionally opt-in until workspace integration is approved; the
existing root test glob does not run these package tests.

Fresh implementation evidence: **122 source tests and 122 emitted-JS tests passed**,
with zero failures, skips or cancellations. This includes 92 API/negative tests
and 30 pin/parity checks using the unmodified #588 Node/Python readers vendored
under `tests/binary-preview/fixtures/oracles/`. Fixtures and reference-reader
SHA-256 values are checked before parity; their Git blobs match the pinned PR.
The interrupted checkout contained only a placeholder reader and test draft.
After recovery, all 92 API checks failed against that placeholder before the
implementation made them pass. Standalone build/types, root typecheck and scoped
ESLint passed.

Exact `corepack pnpm@10.28.2 test` was attempted and failed **before test execution**
at the tsx IPC listener (`listen EPERM`). This is not a passing root suite. No
fresh alternate full V1 suite, GPU, Playwright, Blender or production build is
claimed for this isolated runtime draft.

## Still outside this preview

Full scene hierarchy/instances, material and color encoding, tangents, anchors,
real-asset provenance, nonidentity transforms, shape keys, topology-changing
caches, serializers and version-to-version migrations remain future CORE-002
work. The API cannot validate scientific anatomy, measured dimensions or visual
fidelity. No V1-to-V2 workspace/application cutover, package publication, M0/M1
acceptance or issue completion follows from this draft.
