# Frozen Lotus and Tulip: indexed petal geometry

For #16 only. Each record is one **shared whorl mesh**, not one full
instanced blossom. Lotus has 9/8/7 petal instances; Tulip has two
three-tepal whorls. FlowerPlant hashes the lowercase flower type using
lib/three/noise.ts, then passes hash + 127 × layer index + 721 × blossom
index to PetalWhorl. Both structures use the default single blossom
(index 0). PetalWhorl passes the profile, seed, and quality unchanged into
createPetalGeometry. The receipt records the resolved inputs and seeds.
High is FlowerPlant's default; these are not measurements from a running app.

Hashes cover little-endian typed-array view bytes, including indices,
position, normal, UV, color, and absolute folded position/normal targets.
Every index is in bounds; every undirected triangle edge has two incident
faces. This does not certify orientation or absence of self-intersections.
Sample coordinates are local to the uninstanced petal at open/folded target
endpoints and their halfway blend. They are **not** plant lifecycle stages,
world coordinates, or the per-instance frame callback. No wind, timing,
Lotus pod, Tulip stamens, stem, foliage, whole-plant assembly, materials,
JSX motion, visuals, performance, GPU or browser evidence is claimed.

## Replay
Keep this folder at an absolute path in a separate evidence checkout. From
a clean checkout of 6c3604f3b660f96d1cb708fa9261b44c0e8a78d5, install
dependencies with pnpm 10.28.2 and the frozen lockfile. On little-endian
Linux with Node v24.22.3, Three 0.185.0 and tsx 4.23.13:

    node --import tsx "$EVIDENCE/capture.cjs" > /tmp/legacy-lotus-tulip.json
    cmp "$EVIDENCE/receipt.json" /tmp/legacy-lotus-tulip.json
    sha256sum /tmp/legacy-lotus-tulip.json

Two fresh processes yielded identical bytes:
599381407d29cedcbab820bee522a0c9fea98e07f85052a00e986c7baea974e0.
