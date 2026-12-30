# Private self-contained nominal scene proof

This is a separate experimental wire profile, not an update, replacement, or
delivery of any historical CORE-002 binary. Only the fresh authored
`fresh-wedge.json` input belongs here. There are no external source lookups or
locators, historical donor records, private provenance, captures, real specimen
assertions, or publication rights. It is not exported by the core package.

The adopted CORE-001 authored definition has a rooted RH/Y-up/Z-front graph,
explicit synthetic calibration and exact `source: null`. Its two opaque IDs
and the tuple-encoded placement are independent of the geometry. The nominal
organ-local origin has an explicit parent-frame anchor; the graph rotation and
translation do not bake into local mesh coordinates.

`lc-core002-bundled-synthetic-scene/1` supports only one evaluated-master
static nominal wedge with these portable, contiguous little-endian buffers:

| Semantic role      | Range   | Layout                                                             |
| ------------------ | ------- | ------------------------------------------------------------------ |
| Recipe parameters  | [0,12)  | One float32 triplet (span, reach, rise in authored nominal metres) |
| Evaluated position | [12,60) | Four xyz float32 triplets, 12-byte stride                          |
| Evaluated index    | [60,72) | Six uint16 values in two ordered triangles, 2-byte stride          |

Each range carries SHA-256 and the whole payload has a separate digest. Recipe
members are actual bytes, not locators or a filename. Both the writer's
canonical output and the reader's input have the same 16,384 UTF-16
code-unit cap, measured after JSON escaping; it is not a UTF-8 byte cap. The reader reconstructs
every evaluated byte from the included positive-span/reach, nonnegative-rise
recipe, compares bounds and canonical metadata, and rejects data that do not
follow the recipe even when all digests were recomputed. The positions and
hashes do not depend on a catalog label. CCW is declared in the positive-Z
projection, not under an arbitrary runtime transform. Nominal metres are not
measured botanical data. Input number precision is float32; negative zero
normalizes to zero for this profile.

No legacy/head conversion, authoring callbacks, transform baking, material,
motion, distribution derivative, historical migration, public SDK or gate
acceptance is claimed. In particular, a genuine historical migration must
preserve its own source lineage and cannot use this synthetic recipe as a
replacement. The older published draft V1 reader and its fixtures stay at
their existing version without edits.

After the pinned workspace is installed:

```sh
node packages/core/tests/bundled-synthetic/verify.mjs
```

The verifier and its nested tests use `python3` by default. If it resolves to
the Microsoft Store alias on Windows, set `LC_BUNDLED_SYNTHETIC_PYTHON` to the
path of an installed Python 3 executable in your current PowerShell session:

```powershell
$env:LC_BUNDLED_SYNTHETIC_PYTHON = 'C:\path to Python\python.exe'
node packages/core/tests/bundled-synthetic/verify.mjs
```

Supply only the executable path, not a command line or extra arguments. The
Python witness is required; a launch or verification error fails the run.

The verifier uses the actual private core TypeScript 7.0.2 configurations with
no browser, renderer or Node ambient types, runs the emitted module in Node
and a fresh strict emitted declaration consumer, then checks the definition against landed CORE-001 `defineEvaluation` in tests
only. Two independent Node processes emit the same layout. The standard-library
Python witness interprets the exact bytes and checks hashes, geometry, counts,
IDs, bounds, graph, and source-null condition independently. The Python
program checks this fixture's closed semantic structure, strict primitive
types and exact reconstructed binary bits. It is not a generic canonical
JSON verifier; the Node reader owns the canonical descriptor text check.
The authored recipe is parsed with ordinary JSON parsing semantics.
