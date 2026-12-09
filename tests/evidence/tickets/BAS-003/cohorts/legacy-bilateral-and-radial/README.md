# Legacy bilateral and radial whorl prototypes

Refs #16. Run from a clean checkout of the frozen revision below with its lockfile installed. Set `D` to this cohort's absolute directory in the evidence checkout:

```sh
node --import tsx "$D/capture.cjs" > /tmp/lc-bilateral-a.json
node --import tsx "$D/capture.cjs" > /tmp/lc-bilateral-b.json
cmp /tmp/lc-bilateral-{a,b}.json && cmp "$D/receipt.json" /tmp/lc-bilateral-a.json
```

Frozen source: `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`. The receipt fingerprints every emitted geometry attribute, absolute morph target, triangle index array and three object-space samples of the morph. Hashes use native little-endian typed-array bytes; sample hashes use little-endian Float64 values. All four structures use the single-head path (blossom index zero). One high-quality CPU prototype per descriptor is evaluated, not one mesh per instance.

| Structure | What is checked |
| --- | --- |
| Lily | Two three-instance layers with offsets 0.3 and 0.3 + π/3. |
| Orchid | Seven ordered single-instance descriptors. Opposed offsets and the final two color overrides distinguish asymmetric roles; not seven equivalent petals. |
| Hibiscus | One five-instance layer; the separately specified central column is not meshed here. |
| Peony | Counts 7, 9, then eight inner layers descending from 12 to 5. |

Removing a layer is rejected for each species. Swapping the Lily layers, Orchid accent descriptors or first two Peony layers is also rejected. Layer counts and offsets are authored descriptors, not measured transforms. No assembled plant, center, shader, rendering, animation timing, GPU/browser parity, performance or V2 validation is claimed.
