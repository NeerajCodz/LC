# BAS-003: next-ten CPU evidence (partial)

Frozen V1 source: `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`. This receipt measures the ten model exports listed in capture.ts. Each geometry hash covers three low-tier vertices per top-level surface at each of five bloom stages. Coordinates are cluster-transformed model coordinates rounded to six decimals. The first surface per role retains its coordinates and actual sampled UVs. Organ and instanced-prototype inventories are counts, not posed geometry; JSX-only foliage, scene motion, materials and rendering are not measured.

Dynamics follows the frozen next-ten-specimen-dynamics test. Each constrained/unconstrained cage budget runs four **independently reset** rest configurations, not a continuous reverse-bloom animation. Frame 0 is rest, frame 8 ends forced steps, and frame 18 ends unforced steps. State hashes use JSON serialization of the complete positions array (not rounded); deviations and pin checks are against that stage’s transformed rest. A zero inverse mass identifies a pin. The final reset must exactly restore the full rest array.

## Reproduce

Use a clean detached checkout of the frozen revision, Node 24.22.3 and pnpm 10.28.2. Install dependencies with `pnpm install --frozen-lockfile` (lockfile SHA-256: `27f5dd836f001d486749d7fde9a3c8ca1f63f73eb7748ed52f0bf942066eb83b`). Copy only this evidence directory into its matching path there. From that checkout:

```sh
r=tests/evidence/tickets/BAS-003/cohorts/next-ten
node --import tsx "$r/capture.ts" > /tmp/lc-next-ten-a.json
node --import tsx "$r/capture.ts" > /tmp/lc-next-ten-b.json
cmp /tmp/lc-next-ten-a.json /tmp/lc-next-ten-b.json
cmp /tmp/lc-next-ten-a.json "$r/measurements.json"
sha256sum "$r/measurements.json"
node --import tsx --test tests/next-ten-specimen-dynamics.test.ts tests/next-ten-specimen-geometry.test.ts
```

Observed: byte-identical independent captures, SHA-256 `e3249b0d36c47530584aac91598c697f62a4a6a78602ab00b93d36450f38fcec`; 17 existing tests passed. No browser, GPU, visual fidelity, frame-time or asset validation is claimed. BAS-003 remains open.
