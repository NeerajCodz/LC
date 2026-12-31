# CORE-004: detached private Core import and numerical witness

Scope: the actual private `@lc/core/preview` graph and
`@lc/core/preview/authored-scene` reader built on the merged
[CORE-002 fixtures](../CORE-002/README.md). The root and deep imports are not
exports. Nothing here enables publishing, changes the app, or establishes
specimen, optical, rendering, physics, SDK, runtime or release acceptance.

Run on Node 24 with the pinned workspace toolchain:

```sh
corepack pnpm@10.28.2 install --frozen-lockfile
corepack pnpm@10.28.2 run v2:consumer
node tests/evidence/tickets/CORE-004/verify.mjs
```

The verifier needs a writable OS temporary directory outside the checkout. A
custom `TMPDIR` (or the platform equivalent) is fine as long as it is outside
the repository and does not contain runtime dependencies. The report names
only staged-relative paths.

- **AC1:** Two fresh Node processes load a staged copy of exactly two private
  package manifests and three emitted modules. There is no TS loader, global
  module search, workspace symlink, app, renderer or browser-global shim.
  Actual Node resolve/load hooks observe the permitted graph. The separately
  planted module really imports `three`; the hook detects and rejects it
  before resolution. Node's built-in Web Crypto is present for checksums.
- **AC2:** The fixtures check right-handed Y-up +Z-front, declared metres,
  root/head anchors, identity, reflected nonuniform and sheared transforms
  (including a changed inverse-transpose normal), handedness and winding.
  An explicit fixture host samples a same-instance rotation at .375 s and
  .625 s; these are two discrete constructed times, not continuous motion.
  The raw legacy calibration record is checked separately through the graph
  subpath: scale and all four calibration values remain unknown.
- **AC3:** A separate process checks the hash-pinned, import-free public
  `lib/three/noise.ts` against CORE-001's legacy-raw UTF-16 FNV-1a /
  Mulberry32 vectors. Only the confirmed uint32 draws reach the detached
  host. Its repeated/reversed-input runs preserve ordinal organ assignment
  and actual placed blade points, while a changed seed changes a point.
  This does not make the fan recipe metadata an executable RNG or establish
  cross-backend parity.
- **AC4:** The same emitted import path rejects ten malformed read/migration
  pairs with specific diagnostics and no valid snapshot, including rehashed
  bad geometry. CORE-002's unchanged separate verifier replays 30 shared
  emitted Node/Python negatives and its valid golden conversion.
- **AC5:** The tracked JSON receipts identify the public base revision,
  exact input and staged-output hashes, actual Node/compiler/toolchain,
  commands and scope. The source map binds this candidate independently of
  the enclosing commit (which cannot be self-hashed).

To refresh the five evidence files from a fresh successful run, with the
pinned local compiler and normal Python 3 executable available:

```sh
node tests/evidence/tickets/CORE-004/verify.mjs --write-receipts
```

The refresh actually reruns the four workspace commands before capturing the
detached and separate Node/Python receipts. The ordinary Node workspace
consumer test does not require Python. Differences in legitimate toolchain
metadata across environments should be recorded, not overwritten by a
hardcoded expected success.
