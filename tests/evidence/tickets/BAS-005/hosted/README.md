# Canonical BAS-005 CPU capture

[Actions run 48412512453, job 148691653443](https://github.com/NeerajCodz/LC/actions/runs/48412512453/job/148691653443) used [the exact workflow](https://github.com/NeerajCodz/LC/blob/5ba95a211cd6cff8debcda92d26e0c1c6d314f02/.github/workflows/bas005-frozen-cpu.yml). The two commands ran independently on the same Ubuntu 24.04 x64 hosted runner, not a physical phone. The precise CPU, OS, memory snapshot and run interval are in benchmark.stdout.

Frozen source: `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`; tree: `45c9666a11dc78126da860bbe083c381940292fa`. Lockfile SHA-256: `27f5dd836f001d486749d7fde9a3c8ca1f63f73eb7748ed52f0bf942066eb83b`. Source hashes independently checked against [the frozen manifest](../run-manifest.json). Node 24.22.3, pnpm 10.28.2, tsx 4.23.13; the workflow checks the TypeScript package version 6.0.2 and runtime version 6.0.3 and installs with the frozen lockfile and lifecycle scripts enabled.

```sh
pnpm exec tsx scripts/benchmark-petal-physics.ts gazania,salvia,nicotiana,lantana,echinacea
pnpm exec tsx --test tests/five-floral-forms-catalog.test.ts tests/five-floral-forms-dynamics.test.ts tests/petal-dynamics.test.ts
```

The benchmark and behavior files preserve each command's stdout, empty stderr, exit code (both 0), and UTC start/end verbatim. The complete five-by-two matrix contains 60 finite timings per row after 30 warm-up calls. The separate behavioral run passed 21 tests. All ten hosted replay files are byte-identical to the [existing equivalence fixtures](../equivalence/), so those files are referenced, not duplicated. No tolerance or timing equivalence is inferred.

Original ZIP: artifact ID `16336999163`, 25,652 bytes, SHA-256 `51b856ea7abf327348e7a7caab5b66aa37e660baf15875df618a5cfc571d3647`. Verify all 20 member contents from this directory with `sha256sum -c SHA256SUMS`. Original archive paths `replay/*.json` map to `../equivalence/*.json`. This is separate from [the original alternate-host capture, §21.4 coverage and limitations](../README.md); its recorded failures remain unchanged. No GPU, browser, whole-frame, mobile, thermal, p99, stall or optimization conclusion follows.
