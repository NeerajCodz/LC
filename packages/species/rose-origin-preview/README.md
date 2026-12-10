# Rose mature assembly: public-input reproduction candidate

**Local-only preparation, not publication.** This origin-only candidate builds on
public #615, whose geometry base remains exact public #612. It is not accepted V2 migration, an app/package cutover, a renderer
adapter, whole-Rose parity, release approval or completion of #78.

The mature geometry/pose/morph/bounds arithmetic is unchanged. Implementation
lineage is semantic, not tied to an unpublished commit:

- `assemblyRevision: 'mature-support-bodies-v1'`.
- `supersedesAssemblyRevision: 'mature-transform-only-preview'`.
- `sourceRevision: '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'` identifies the
  exact publicly reachable frozen V1 source, not the implementation revision.

The earlier transform-only shape had 47/44/43 available instances and 20/5/5
unresolved placements (all-on / leaves-off / stem-off). Its `transformOnly` and
`unresolvedSepalPrototype` fields are absent here; exact source locator keys now
identify appended body instances. There are no duplicate unresolved records.

## Exact public inputs

Public base #612: `b4fe287079f7e68c0b46d20aff09350c1c73fee9`, tree
`941be4d93bce81ea7466761b67803a9dc0abb083`. Its unchanged #604 ancestor is
`160cad2096777bc6b31041a3693b259814c11b2e`. The committed shell module tree is
`4fddd8f6b556cef97ceb941cb54330e9c8089d41` and runtime `index.ts` blob is
`0d5b82540705f27f29581d294acf59d5868e69c1`.

These independent public subtrees are required as **untracked inputs**, not
merged PR histories or files included in this origin-only commit:

| Public head                                     | Canonical subtree                           | Exact tree                                 |
| ----------------------------------------------- | ------------------------------------------- | ------------------------------------------ |
| #609 `80ebe6ab172f152fc0486e2028834d9051b38ac1` | `packages/species/rose-head-layout-preview` | `8a61b9961fbcf922ff720a80fbe0e3fd3711c0d9` |
| #610 `9b2d0cf736823638fbdde56f858f511928ec69ce` | `packages/species/rose-stem-preview`        | `10236b4f0ef98c48592063ab2ffd5ba090f91c81` |
| #611 `99ded23db97254ce07a0bc1f7d800f035794682a` | `packages/species/rose-calyx-preview`       | `682f62723e72b34ef5f8486690cd2af7aab7d86f` |

The corrected #610 head is a direct child of
`aea51f20553b07e8124c55fa96b2ae2fa66a09d0`. Its only change is five emitted
`.js` test specifiers; runtime bytes are unchanged. The exact corrected
`test/parity.test.ts` blob is `8d9588f57a6c4a4364a62ab0fc9efc3f04105c7a`.
The full regular-file inventory is verified from the pinned subtree, not copied
from an older materialized input.

The complete calyx `THIRD_PARTY_NOTICES.md` is mandatory, blob
`6dd97fadc440de27e53d71ee02924678a79b650d`. Its full Three.js r185 notice is
preserved byte-for-byte and checked against the installed, locked Three 0.185.0
license. Copying only the calyx runtime files is not the documented setup.

### Explicit setup in a disposable worktree

Start from a local checkout containing this correction to public #615
`6318b412f251cb03dbf44e125f209c7ad4385aa1`. #612 remains the immutable geometry
and verification base; the net tracked diff from #612 contains only this directory.
Do not merge/cherry-pick the three dependency histories to make tests pass.
The fetch/install commands below are explicit operator setup; **tests and the
materializer never fetch or install**, including Git lazy-object fetching.

```sh
scratch=$(mktemp -d)
git worktree add --detach "$scratch" HEAD
cd "$scratch"
for pin in \
  80ebe6ab172f152fc0486e2028834d9051b38ac1 \
  9b2d0cf736823638fbdde56f858f511928ec69ce \
  99ded23db97254ce07a0bc1f7d800f035794682a
do
  git fetch --no-tags https://github.com/NeerajCodz/LC.git "$pin"
done
# Node 24; the repository specifies pnpm 10.28.2 and Three 0.185.0.
corepack pnpm install --frozen-lockfile --ignore-scripts
node --experimental-strip-types packages/species/rose-origin-preview/test/public-inputs.mts materialize
node --experimental-strip-types packages/species/rose-origin-preview/test/public-inputs.mts verify
```

All three destinations must be absent. Setup validates exact commit SHA-1,
subtree IDs, every tree/blob SHA, regular file modes, canonical relative paths,
and complete inventory before writing. Symlinks, existing destinations, extra or
altered files, wrong modes, missing objects and missing/modified notices fail
closed. It does not overwrite an existing input or silently use another checkout.
The materializer creates only the three documented subtrees, untracked; failure
during creation removes only destinations newly created by that invocation.

`verify` performs read-only validation. The setup tests create their own disposable
worktrees and prove missing/wrong/stripped notices, byte drift, extra files,
executable/special-mode drift, symlink destinations/contents and missing Git objects are
rejected. No source pin or filesystem path outside these public inputs is needed.

### Root typecheck boundary

After the exact explicit setup above, run
`corepack pnpm typecheck --incremental false`. It passes with the unchanged root
compiler configuration and corrected public stem input. Without setup, the three
untracked inputs are absent: root typecheck still reports three missing modules
and eight consequent implicit-any errors. This is **not a standalone hosted-build
or deployment fix**. No input is committed or automatically materialized.

The two origin tests use `.mjs` specifiers resolved by TypeScript/tsx to the
existing `public-inputs.mts` file. Its direct Node CLI path above is unchanged.
An older materialized stem is rejected by blob drift; use a fresh disposable
worktree rather than bypassing verification or overwriting inputs.

### Rights and other gates

The required notice covers the Three.js-derived collar interpolation/sampling
and sRGB portions stated in #611. It is not a license grant for all LC or frozen
V1-derived content. No top-level LICENSE file is present in the pinned #612
source tree. This preparation preserves the known notice but does **not** settle
broader rights or authorize release/publication. Independent review, explicit
publication authorization and the broader #78 work remain outstanding.

## Data-only API and preserved origins

```ts
import { createLegacyRoseOriginPreview } from "./index";
const rose = createLegacyRoseOriginPreview({
  rooted: true,
  stem: true,
  leaves: true,
  coordinateSpace: "world", // or actual evaluated 'head-local'
  position: [1.3, -2.7, 4.2],
  rotation: [0.31, -0.47, 0.83], // XYZ Euler, radians
  scale: 1.7, // positive uniform scale
  quality: "overview", // overview / low / medium / high / ultra
});
```

Defaults are identity outer pose, unrooted, Stem/leaves on, high quality. State is
only **mature-quiescent**: bloom/growth 1, no entrance, wind, contact, cursor or
pulse. Unknown options, arbitrary seed/time/growth/bloom, invalid booleans,
triples, tiers and nonpositive/nonfinite scales throw `RangeError`.

All geometry uses `legacy-unmeasured` units. Matrices are binary64 column-major;
geometry buffers are the reused neutral modules' Float32/Uint16 arrays. Outputs
are caller-owned; repeated builds are fresh. No physical calibration is implied.

For `P = T(position)*Rx(x)*Ry(y)*Rz(z)*S(scale)`, rooted wrapper
`A = Ty(rooted ? 2.15 : 0)` and evaluated head tilt `H = Rx(.65)`:

- `worldFromStem = P*A`, `worldFromHead = P*A*H`.
- World output uses `spaceFromWorld = I`.
- Head-local output uses `inverse(P*A*H)` on **every** mesh and the axis-base
  point. It is not merely an unrooted plant.
- `frames.stem/head` map authored local frames to the selected output space.
- `axisBase` is the physical stem-axis base even when Stem is hidden, never a
  root mesh, camera/soil/bounds origin or weld. World output is `P*[0,-2.15,0]`
  unrooted or `P*0` rooted. Both wrappers in head-local give
  `[0,-2.15*cos(.65),+2.15*sin(.65)]`.

Frozen default Stem does not consume the published attachment provider `H`;
that value is stem-parent-local, not `P*A*H`. The stem does not rotate as one unit
with the head. Its authored top-ring center retains `sin(3.14)*.07 ≈ .00011149`
on X; no head/collar weld or extra grouped body pose is applied.

The prior finite-output correction is retained: the exact exported axisBase and
all five frames, all instance matrices and final evaluated bounds are checked.
The world case `{scale:1e308,stem:false}` rejects its overflowing axis metadata;
its representable head-local counterpart remains accepted. No arbitrary scale
cap is introduced.

## Shared bodies and exact ordering

The old petal/collar/stem/rachis instance prefix and geometry indices stay intact.
New bodies are appended: **five sepals first**, then **fifteen leaflets only when
`stem && leaves`**. One shared seed-32 sepal prototype and one shared seed-73
leaf-blade prototype come directly from the reviewed neutral support wrapper.

- Sepal matrix: `frames.head * calyx.sepal.headFromLocal`.
- Leaf matrix: `frames.stem * support.sprig.leaflet.toStem`.
- Body `foldedWeight` is explicitly **0**, matching frozen Mesh initialization.
  All seven buffers remain intact, including dormant absolute closed positions
  and closed normals. No clamping of existing petal signed weights occurs.
- `source.kind:'sepal'` keeps `sourceSepalIndex`; `source.kind:'leaflet'` keeps
  `sourceSprigIndex` and `sourceLeafletIndex`. These are frozen array locators,
  not stable/approved organ IDs. Support geometries expose the neutral wrapper's
  `supportKind` and fixed `sourceSeed`, not new taxonomy or identities.
- No transform-only duplicate, unresolved prototype, hair mesh, extra center,
  Branch or root is emitted. Real `FlowerCore` runs and returns no geometry for
  `center:'none'`; frozen Rose has no `blossoms` Branch path.

| Flags                            |                            Mesh instances | Shared geometries |
| -------------------------------- | ----------------------------------------: | ----------------: |
| Stem + leaves                    | 67 = 47 previous + 5 sepals + 15 leaflets |                11 |
| `leaves:false`                   |               49 = 44 previous + 5 sepals |                 9 |
| `stem:false`, either leaves flag |               48 = 43 previous + 5 sepals |                 8 |

Stem false retains head/calyx/sepals and rooted `A`, while suppressing stem,
rachises and leaflets. Leaves false removes only rachises/leaflets.

## Tight available-mesh bounds

`bounds.scope` remains `available-mesh-only`, not a general botanical envelope or
whole-Rose parity claim. Bounds visit every actual available vertex after signed
absolute morph and composed transform, not transformed local AABB corners.
Compared with the previous preview, `vertexCount` increases by
`5*Nsepal + (stem && leaves ? 15*Nleaf : 0)`.

Restored geometry need not enlarge global faces: the identity-pose support bodies
are contained by earlier global bounds. A separately verified XYZ `[3,2,2]`
case does expand minX from approximately `-.852` to `-1.079`. The test rejects
stale old bounds while retaining the **correct new vertex count**, independently
of count/omission tests; the contained case does not demand artificial expansion.

## Actual-source CPU verification

The existing unchanged-source oracle is retained: SHA-256 checked Git objects
for all 19 frozen files at `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, actual
Rose → FlowerPlant → default Stem/LeafSprig, six PetalWhorls, Calyx,
FlowerInteraction and FlowerCore, with real Three **0.185.0**. Inert hook plumbing
runs child-first layouts, passive effects and actual frames by priority. It
asserts the active **−2** head update and attachment copy before world matrices.
Only irrelevant GPU petal material creation is stubbed; no geometry/pose source
is rewritten and the oracle imports no preview implementation.

Actual geometry calls are observed without alteration to verify seeds 32 and 73.
All five source sepals share one real geometry. Each V1 LeafSprig shares one
geometry among its five leaflets, but the three sprigs allocate **three distinct,
byte-equal geometries**. The neutral assembly deduplicates them into one prototype.
The oracle asserts real Mesh objects, zero morph, absolute targets and no Rose
hair children. Every body's placement and evaluated vertex is compared. All
**seven distinct buffer storages** byte-match: positions, normals, UVs, colors,
indices, closed positions and closed normals, including dormant targets.

For tested ordinary poses, support matrices/vertices use `2e-14` tolerance and
support buffers compare byte-exactly. Prior Float32 petal-instance allowances
remain: frames `5e-14`, composed petal matrices `2.5e-7`, petal vertices and
aggregate source bounds `4e-7`; neutral tight-bounds traversal `1e-14`. Signed
Float32 petal weights/colors and a nonzero Float32 rounding witness remain tested.
These are storage/roundoff tolerances, not calibrated physical errors.

Source and emitted verification exercise **40** parity scenarios: 32 overview
wrapper/space/pose/flag combinations, plus four other quality tiers in **both**
world and head-local space with nontrivial outer pose. Baseline-proven negative
controls cover origin/tilt/order, prototype confusion, omitted bodies, nonzero
support fold, wrong support transform, dormant-target corruption, stale counts,
stale bounds, wrong flags and initial rather than evaluated sprig pose.

## Running bounded checks

```sh
corepack pnpm typecheck --incremental false
GIT_NO_LAZY_FETCH=1 TSX_DISABLE_CACHE=1 node --import tsx --test packages/species/rose-origin-preview/test/*.test.ts packages/species/rose-stem-preview/test/parity.test.ts
node node_modules/@typescript/native/bin/tsc -p packages/species/rose-origin-preview/tsconfig.test.json
node node_modules/@typescript/native/bin/tsc -p packages/species/rose-stem-preview/tsconfig.test.json
node node_modules/eslint/bin/eslint.js packages/species/rose-origin-preview
node node_modules/prettier/bin/prettier.cjs --check packages/species/rose-origin-preview
GIT_NO_LAZY_FETCH=1 node --import tsx packages/species/rose-origin-preview/test/verify-emitted.mjs
```

Emitted runtime compiles with `lib:['ES2022']`, `types:[]`, checks declaration
consumers (including rejection of superseded fields), and loads only six
allowlisted neutral modules into contexts without Node, DOM, React or Three.
The host oracle performs the parity comparisons. See `VERIFICATION.md` for the
fresh bounded dependency regression results.

No root-wide suite, app build, browser, GPU, Playwright, material/shading, dynamic,
visual/silhouette, performance, export, cross-engine or full #78 validation is
performed or claimed. Independent review and permission to publish remain separate gates.
