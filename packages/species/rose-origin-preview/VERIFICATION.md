# Corrected-public-input reproduction verification

## Exact public baseline and correction

This private follow-up starts directly at public #615
`6318b412f251cb03dbf44e125f209c7ad4385aa1`, whose parent is exact #612
`b4fe287079f7e68c0b46d20aff09350c1c73fee9`. The #612 verification base and
unchanged #604 ancestor remain pinned. A fresh Git repository fetched only
public #615, #609, corrected #610 and #611 objects using read-only transport.
No private implementation history or other PR history was imported or merged.
Only origin test specifiers, public-input pins and these documents changed.

Corrected public #610 `9b2d0cf736823638fbdde56f858f511928ec69ce` is a direct child
of `aea51f20553b07e8124c55fa96b2ae2fa66a09d0`. Its complete delta is exactly five
emitted-specifier imports in its parity test. The verified stem subtree is
`10236b4f0ef98c48592063ab2ffd5ba090f91c81`; corrected parity-test blob is
`8d9588f57a6c4a4364a62ab0fc9efc3f04105c7a`. No stem runtime or oracle changed.

Public #609 and #611 pins/subtrees and the complete #611 notice are unchanged.
The mandatory notice blob remains `6dd97fadc440de27e53d71ee02924678a79b650d`.
The materializer reads and verifies every regular mode/path/blob and byte from
these exact trees. All three directories remain untracked inputs; none is part
of this correction. Exact input IDs and setup commands are in `README.md`.

The fresh checkout installed its own existing frozen dependencies with scripts
disabled (423 packages; pnpm 10.28.2, Three 0.185.0, tsx 4.23.13). Root manifest,
lockfile and compiler configuration are byte-identical to #615. The original
`.mts` setup CLI still works directly; only its two test import specifiers use
`.mjs`. Materializer logic is byte-identical after normalizing the two updated
stem-pin strings. No guard, test assertion or runtime code was weakened.

Origin `index.ts` remains byte-exact to #615, blob
`222cc55957aee6e2a607b35a9dbbabeb2dd94acd`. Frozen source callbacks and hashes,
assembly revision, numerical arithmetic and finite-output guards are unchanged.

## Fresh focused results and typecheck boundary

| Check                                                                     | Result                                                                       |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Original #615 with its old exact inputs                                   | Seven TS5097 errors reproduced                                               |
| Corrected pin against old materialized stem                               | Rejected parity-test blob drift                                              |
| Corrected candidate without input setup                                   | Three TS2307 missing-module errors and eight consequent TS7006 errors        |
| `corepack pnpm typecheck --incremental false` after exact corrected setup | Passed, unchanged compiler configuration                                     |
| Origin source tests, including provenance/security                        | **115/115 passed**                                                           |
| Corrected public stem parity tests                                        | **5/5 passed**                                                               |
| Combined focused source checks                                            | **120/120 passed**, zero skipped                                             |
| Emitted assembly                                                          | **40/40** actual-source cases, six neutral modules and declarations verified |
| Scoped origin/stem TypeScript                                             | Passed                                                                       |
| Scoped ESLint, Prettier and `git diff --check`                            | Passed                                                                       |
| Exact immutable public input verification                                 | Passed                                                                       |

The 115 origin tests comprise availability 1, contracts 34, public-input checks
4, offline setup 10, actual-source oracle/controls 60 and body integration 6.
The setup cases retain missing/wrong/stripped-notice, byte-drift, extra-file,
executable/special-mode, symlink, existing-destination and missing-object
negatives. Notice verification retains the complete installed Three r185 license
verbatim. Tests/materializer perform no fetch/install, including lazy Git fetch.

The passing root check is conditional on the documented explicit setup. A clean
checkout without these untracked dependencies still fails as shown above. This
is not a standalone hosted-build, Vercel, packaging or deployment fix. No runtime
input is automatically generated or committed, and no root configuration was
relaxed to hide the missing modules. This run does not repeat the earlier full
shell/head/calyx regression suites or claim new results for those suites.

## Preserved CPU evidence and limits

The 40 parity cases are 32 overview combinations of wrapper, output space,
identity/nontrivial outer pose and flags, plus four higher qualities in both
world and head-local space. All 19 source files are SHA-256 checked against
frozen Git objects. The real source Rose and active children run unchanged
ordered layout/frame callbacks, including the priority -2 head update and
attachment copy, on real Three r185 CPU objects.

Actual source calls verify seeds 32/73. Every support body has a real source
Mesh, zero fold and seven distinct buffers byte-checked. Source sepals share
one geometry; three source sprigs allocate three byte-equal leaflet geometries.
No Rose hair children are present. Old instance and geometry prefixes remain
unchanged. Totals are 67/11 all-on, 49/9 without leaves and 48/8 without Stem.
No stale transform-only records remain. Support matrices/vertices use `2e-14`
tolerance; prior petal Float32 witnesses and tolerances remain unchanged.

Thirteen baseline-proven comparator mutations reject wrapper/tilt/order/origin
errors, petal fold clamping, wrong support prototype, omitted body, nonzero
support fold, stale visits, wrong support transform, dormant-target corruption
and initial sprig pose. Additional tests reject ignoring either foliage flag.
An independent XYZ `[3,2,2]` witness rejects stale bounds with the correct new
visit count: minX changes from approximately `-.852` to `-1.079`. Identity-pose
support bodies remain contained; the test accepts unchanged global faces.

Overflow guards remain tested: world scale `1e308` with hidden Stem rejects its
nonfinite axis base; the same head-local case succeeds when representable.
The asymmetric finite `8.25e307` control passes with all 67 bodies, and the
48-case finite-extreme-input invariant requires rejection or entirely finite
derived output. No arbitrary scale cap is added.

## Commands after explicit corrected public setup

```sh
corepack pnpm typecheck --incremental false
GIT_NO_LAZY_FETCH=1 TSX_DISABLE_CACHE=1 node --import tsx --test \
  packages/species/rose-origin-preview/test/*.test.ts \
  packages/species/rose-stem-preview/test/parity.test.ts
node node_modules/@typescript/native/bin/tsc -p packages/species/rose-origin-preview/tsconfig.test.json
node node_modules/@typescript/native/bin/tsc -p packages/species/rose-stem-preview/tsconfig.test.json
node node_modules/eslint/bin/eslint.js packages/species/rose-origin-preview
node node_modules/prettier/bin/prettier.cjs --check packages/species/rose-origin-preview
GIT_NO_LAZY_FETCH=1 node --import tsx packages/species/rose-origin-preview/test/verify-emitted.mjs
node --experimental-strip-types packages/species/rose-origin-preview/test/public-inputs.mts verify
git diff --check
```

The emitted assembly uses ES2022 only and runs six allowlisted neutral modules
without Node, DOM, React or Three in its runtime context. The host oracle supplies
the CPU comparison. All dependency directory bytes are retained unchanged.

## Outstanding gates

The complete #611 notice covers only its stated Three-derived portions, not all
LC or frozen V1 content. No top-level LICENSE exists in pinned #612. Broader
rights, independent review and publication authorization remain separate gates.
This correction does not override #147/#148 or establish #78 acceptance.

No unrelated full suite, build, browser, GPU, Playwright, Vercel/configuration
write, deployment, material/shading, dynamic/visual/full #78 or release validation
was performed. No push, PR, post, merge, force update, closure or publication.
