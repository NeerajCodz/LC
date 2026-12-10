# Legacy stem node frame preview

This isolated PHY-003 (#110) preview writes the exact frozen V1 unpitched
BotanicalStem node decoration frame into a caller-owned 16-slot
`Float64Array`. The array is column-major and stem-local, from authored node
`t`, azimuth `angle`, optional XYZ `offset`, and the current stem length, support
height, growth, and X/Z bend and drop. The output preserves the local radial
basis, vertical growth, and shear instead of approximating it as TRS.
Coordinates are legacy authored units.

The actual V1 path is
[BotanicalStem's node decoration update](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/components/flowers/BotanicalStem.tsx#L277-L305)
and
[writeStemNodeMatrix](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/lib/three/plantAttachments.ts#L101-L135).
It is not the leaf's separately pitched/scaled group, the rendered head
frame, a dynamic bounding-box writer, or a world-space adapter. The frozen
minimum growth for the collar differs from the scalar `headY` used by #109.
The runtime imports neither #109 nor any renderer, DOM, app, or host clock.

Node `t`, support, and growth are constrained to [0, 1]. Stem length is finite
and positive; angle, offset coordinates and motion components are finite.
Malformed or nonfinite derived values reject before the writer changes any
slot. Finite singular and reversing frames are intentionally preserved, not
repaired or claimed to be invertible. The local ring is not guaranteed to
remain round under nonuniform ancestor transforms.

## Scoped verification

The test reads [frozen LC V1 Git objects](https://github.com/NeerajCodz/LC/tree/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5)
and the exact public [#613 spring replay snapshot](https://github.com/NeerajCodz/LC/commit/1e4f3227bf2a4027b4f47f02fc5b810b82cf0ea2).
The spring snapshot's sole parent is the reviewed main commit
`110adf06645eba0f318f4121af037b80a2703382`, which descends from frozen V1.
Its `index.ts` Git blob is `fd598f6ed3a3bfc2c58c895559a2c2d1855911f0`
and the source SHA-256 is
`7d7f04164775c809ec6bfdd481a383509bfac013d3e69ed4231ea86f4b42b53f`.
No implementation is substituted from a later branch head.

Tests verify SHA-256s on the frozen bytes, then execute the complete, unchanged
V1 writer in memory with real Three 0.185.0 matrices. The tests do not vendor
the V1 modules, raw fixtures, or the #613 implementation. Canna nodes come from the pinned
TypeScript syntax, and the reviewed #613 source re-emits to the exact verified
JS digest. Spring replay generates only test inputs; it is not a runtime
dependency. Actual Three Object3D composition checks both origins with rotated
nonuniform ancestry, not browser/visual or whole-plant parity. Passionflower
supplies a support-height control, not an assertion that its renderer uses
these collars.

Verified with Node 24 and pnpm 10.28.2. Use a non-shallow clone of the
[public LC repository](https://github.com/NeerajCodz/LC) and check out a
revision containing this preview. Before the scoped checks, fetch the exact
reviewed public input and install the locked dependencies without lifecycle
scripts. The tests read local Git objects only, fail clearly if one is
missing, and never fetch or fall back to a different revision themselves.

```sh
git fetch --no-tags origin 1e4f3227bf2a4027b4f47f02fc5b810b82cf0ea2
corepack pnpm install --frozen-lockfile --ignore-scripts
src=packages/physics/src/legacy-stem-node-frame-preview
tests=packages/physics/tests/legacy-stem-node-frame-preview
node --import tsx --test "$tests/frame.test.mts"
node_modules/.bin/tsc -p "$tests/tsconfig.json"
out=$(mktemp -d)
node_modules/.bin/tsc -p "$src/tsconfig.json" --outDir "$out"
LC_STEM_NODE_EMITTED="$out/index.js" node --import tsx --test "$tests/frame.test.mts"
node "$tests/mutations.mjs" "$out/index.js"
```

This is a partial compatibility spike only. M0, QA-M5, complete #109 and
#110 acceptance are not established. No assets, production integration,
release, issue closure, browser, Playwright, or GPU testing are part of this
preview.
