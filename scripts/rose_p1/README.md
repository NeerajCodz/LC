# Rose P1 opt-in developer verifier

Run from the repository root on little-endian Linux with Python 3.12.16 and
Node 24.24.0. There are no third-party Python or Node dependencies. The verifier
requires the exact tracked `packages/species/src/rose/vegetation.mjs` from
[LC draft #628](https://github.com/NeerajCodz/LC/pull/628). Its geometry and
owner order must match the original static evaluation at seed 1234 and keys
0, 0.5 and 1. There is no input-path override, and nothing is registered with
the application, SDK, default test runner or CI.

```sh
python3 -B -ES -m unittest discover -s tests/species -p 'test_rose_p1_*.py' -v
python3 -B -ES -m scripts.rose_p1.lower_p1
python3 -B -ES -m scripts.rose_p1.graft
python3 -B -ES -m scripts.rose_p1.p1_contact sweep
python3 -B -ES -m scripts.rose_p1.p1_contact bvh
```

Each explicit verifier command emits JSON on stdout. Keep any derived output
outside the repository. Run the two contact checks sequentially on one CPU
and compare their JSON output byte for byte. They use two broad phases and
the same exact pair-classification predicates. Coordinates
use a scale of 2^85 units per metre, with rational values represented as
integer numerator and denominator pairs; do not read them as JavaScript
numbers when verifying exactness.

This is source and verification tooling for one static graft between the
original represented lower stem and prickle1. It does not rebind normals, UVs
or materials, repair any other join, validate physical measurements, render
the viewer, deliver a GLB or master, or certify a migrated flower. The other
38 original interference cycles are intentionally retained. No asset,
capture, dataset or downstream license grant is included. See
[ADR-015](../../tests/evidence/tickets/DEC-004/rights-policy-decision.md) for
the code-only disposition.
