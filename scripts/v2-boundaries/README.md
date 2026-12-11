# Opt-in resolved boundary checker (CORE-003 preview)

Refs #53. Runnable **provisional** enforcement of the reviewed [#577 matrix](https://github.com/NeerajCodz/LC/pull/577), not a workspace migration or acceptance of CORE-003. `main` remains the existing application. This directory adds no root command, CI hook, package export, dependency, lockfile change, source move or publication. Promotion still requires the architecture and baseline decisions in #56/#147 and independent review.

## Run

Requires the repository's installed TypeScript compiler API and Node 24 (native `.mts` stripping). The checker uses `typescript`, not the separately installed `@typescript/native` executable. Each result records the API's actual `compilerVersion`; do not infer it from the lockfile label.

```sh
node scripts/v2-boundaries/cli.mts <source-root> <manifest.json>
node scripts/v2-boundaries/cli.mts <source-root> <manifest.json> --resolve-only
```

The source root can be a separate checkout. Paths in the manifest are relative to that root, **not** to the manifest file. Both commands are read-only. Audited source, package entrypoints, Blender files and downloaded modules are never executed. Results are JSON on stdout:

| Status       | Exit | Meaning                                                                                                                            |
| ------------ | ---- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `allow`      | 0    | The explicitly selected TypeScript graph meets this limited policy.                                                                |
| `resolved`   | 0    | Resolve-only control succeeded, with policy disabled. **Not an allow.**                                                            |
| `deny`       | 1    | Resolution/typechecking completed, and a named policy rule was violated.                                                           |
| `incomplete` | 2    | Missing symbols/files, diagnostics, unsupported constructs, opaque dependencies or another unproven boundary prevent a conclusion. |
| `invalid`    | 2    | Manifest/input validation failed.                                                                                                  |

`resolution` separately distinguishes complete graph resolution from policy coverage. `declarations` reports referenced symbol provenance separately from actual import `edges`: known host, actual compiler standard library, owned source or opaque declaration. An opaque installed dependency can resolve yet remain `incomplete` for policy. If any prerequisite is incomplete, that status takes precedence even when other resolved edges have violations. **Never count exit 2 as a successful negative control.**

## Explicit manifest

Example for an isolated core preview that actually has `packages/core/src/index.ts`:

```json
{
  "version": 1,
  "units": [
    {
      "id": "core",
      "role": "core",
      "root": "packages/core",
      "entries": ["src/index.ts"]
    }
  ],
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "target": "ES2022",
    "lib": ["es2022"],
    "types": []
  }
}
```

The tool checks **only named entries and their reachable owned sources**. Supply every intended entrypoint; empty `entries` is allowed for a dependency unit. At least one entry or Blender bundle is required. All unit roots must exist, be disjoint and stay within the real source root. Entries must be real local TypeScript files. Supported unit roles are `web`, `react`, `three`, `engine`, `core`, `math`, `taxonomy`, `geometry`, `materials`, `animation`, `physics`, `species`, `gpu`, `compiler`, `exporters`, `blender`, `registry`, `cli`. Roles classify ownership; this preview does not enforce every proposed layer-to-layer direction.

Resolution modes are explicit `ESNext` + `Bundler` or `NodeNext` + `NodeNext`. `lib` and `types` must be explicit, preventing accidental ambient type-package discovery. Optional `paths`, `baseUrl` (only `.`), `customConditions` and `jsx` are passed to the actual TypeScript resolver. Unknown options are rejected. Strict/no-emit checking is forced; no root tsconfig is silently inherited. The options must represent the consumer being checked. Differing production options need a separate audit, not an assumed pass.

Each unit's package name and actual export map come from files on disk, not the manifest. Cross-unit `paths` aliases and relative escapes fail even if their names resemble a public package. Missing/non-exported subpaths stay unresolved. Fixture-only `@lc/*` maps do **not** create or promise those real LC package exports; in particular `@lc/core/ids` is only a synthetic test contract here.

## Enforced subset

- Resolves static imports, re-exports, import types, import-equals and literal dynamic imports. Type-only edges are retained. TypeScript's real NodeNext conditions/extension substitution/exports resolution is used; resolved identities are canonicalized through symlinks.
- Walks owned transitive source edges and referenced owned declaration sources. A local or separately owned bridge cannot hide a host dependency from a core/math origin, or a renderer from taxonomy.
- Identifies known React/Next/Three/React-Three/WebGPU/Blender/Node host packages and resolved DOM/worker/host declarations. A locally defined `HTMLElement` name is not mistaken for the DOM declaration. Host JSX in core/math/taxonomy or Blender is also rejected.
- Packages/pipelines cannot depend back on an application. Cross-unit relative paths or tsconfig aliases cannot replace public exports.
- Blender's declared inputs are located separately from executable imports. Their authorization is an explicit attestation; finding bytes never grants rights.

Unmodelled external packages and referenced ambient declarations are deliberately **opaque**, not assumed portable from a `.d.ts` stub. A resolved ambient type from an unowned `compilerOptions.types` package is `incomplete` with `opaque-declaration`, while resolution itself can remain complete. Its nested fields are not guessed to be portable or declared successfully denied. Referenced declarations in owned sources are followed; only fully resolved known host dependencies can produce a denial. Actual compiler standard-library declarations are distinguished by compiler provenance, not merely a lib-like filename. Loaded but unreferenced ambient packages do not by themselves create a dependency. Cross-unit global declarations are not promoted to public exports by an unrelated side-effect package import. Known host packages may be terminal adapter dependencies, but this is not a recursive audit of their hidden JavaScript implementations. Ambient-only module imports for which the resolver cannot supply a file remain incomplete. Computed imports, dynamic import options, `require()`/`eval()`, triple-slash references, ambient module augmentation and diagnostic-suppression comments also remain incomplete rather than being silently ignored.

This is a static, configuration-scoped check, **not a sandbox or proof of runtime purity**. It does not detect every indirect dynamic execution technique, verify declaration/runtime parity, execute geometry, resolve architecture/asset rights, check all package cycles/directions, build a workspace or establish browser/GPU parity. A larger or unsupported graph needs deliberate follow-up, not relaxed policy. Limits include 256 units/entries per unit and 4096 traversed owned source files; the CLI manifest is capped at 256 KiB.

## Serialized Blender inputs

A unit with role `blender` and no executable entry can provide:

```json
{
  "owner": "blender",
  "snapshot": { "path": "assets/snapshot.json", "version": "example-v1" },
  "sidecars": [
    {
      "path": "assets/data.bin",
      "authorization": "authorized",
      "evidence": "reviewed reference supplied by the operator"
    }
  ]
}
```

Place bundles in manifest `blenderInputs`. Snapshot version is a declaration, not schema validation; file contents are not decoded or executed. Sidecar authorization is `authorized`, `unverified` or `denied`; `authorized` requires a nonempty evidence reference. The tool does not fetch or legally evaluate that reference. Missing/escaped bytes are incomplete even when authorization is denied. All snapshots/sidecars must be regular files inside the real source root.

## Standalone verification

The root app's TypeScript project excludes only `scripts/v2-boundaries` for this checker. The app's typecheck does not validate these files. The checker runs directly on Node, so its relative imports name the actual `.mts` sources. Only the checker's own strict, no-emit NodeNext config permits those imports.

Run this opt-in check from the repository root to typecheck every checker source and test file before running the native CLI and checker tests:

```sh
node node_modules/typescript/lib/tsc.js --project scripts/v2-boundaries/tsconfig.json --pretty false &&
  node --test scripts/v2-boundaries/tests/*.test.mts
```

For scoped lint:

```sh
node node_modules/eslint/bin/eslint.js scripts/v2-boundaries --no-cache
```

`tests/plan-577.json` is copied byte-for-byte from reviewed commit `2d14bd06b3897787ab116dbd4149781dc57f2de3`, `tests/evidence/tickets/CORE-003/draft/boundary-cases.json`. All 33 cases use real temporary source files, actual synthetic package export maps and the actual compiler API. Every case first runs a resolve-only control on the **same files/options**; all 27 denial controls must resolve before their named policy class counts. Synthetic host packages are type/build fixtures, not real React/Blender runtime tests. No audited module is executed.

The 12 independent controls from PR #603 review `6274134243` are retained in `tests/review-603.test.mts`, including the two formerly false-allow opaque ambient cases. Additional provenance controls distinguish standard libraries, local and owned sources, merged declarations, unreferenced packages and cross-unit globals. These checks do not add a claim to audit every TypeScript semantic surface.

Additional tests cover unresolved imports/ambient types, hidden transitive imports, inline/import-expression types, aliases impersonating exports, unavailable public subpaths, NodeNext conditions, local name shadowing, JSX fragments, suppressions, malformed/accessor input, missing Blender bytes and read-only CLI exit behavior. Test-generated files live in disposable temporary directories and are removed.

Scope: only this directory's CPU tests/typecheck/lint. Full root suite, production build, Playwright and GPU runs are intentionally not part of this opt-in preview evidence. No M0, full CORE-003 or migration completion claim is implied.
