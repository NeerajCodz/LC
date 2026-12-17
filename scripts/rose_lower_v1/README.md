# Cumulative lower Rose opt-in verifier

Run from the checkout root on little-endian Linux. This source-only verifier
uses Python 3.12.16, Node 24.24.0 and the one tracked vegetation generator used
by the [P1 verifier](../rose_p1/README.md). No third-party packages are needed.

Choose an explicit prefix and mode:

```sh
python3 -B -ES -m scripts.rose_lower_v1 p5 local
python3 -B -ES -m scripts.rose_lower_v1 p5 sweep
python3 -B -ES -m scripts.rose_lower_v1 p5 bvh
python3 -B -ES -m unittest discover -s tests/species -p 'test_rose*.py' -v
```

- p5: P1 → P5
- p2: P1 → P5 → P2
- p0: P1 → P5 → P2 → P0
- p3: P1 → P5 → P2 → P0 → P3
- p4b: P1 → P5 → P2 → P0 → P3 → resampled P4 (view B only)
- w: p4b → W (first branch root; remaining physical contacts are unchanged)

Local mode replays the specific cut/graft receipts and cumulative indexed
join. Sweep and BVH also replay the complete ordered contact partition in both
the exact rational and independently rounded binary32 geometry. The two
broad phases share the same exact narrow predicates. Run the full modes
sequentially on one CPU and compare their outputs byte for byte. Compact
UTF-8 JSON plus one LF is written to stdout; progress is on stderr. There is
no input override or automatic execution. Keep derived reports out of Git.

| Prefix | Local bytes | Local SHA-256 | Bytes per full mode | Full SHA-256 |
| --- | ---: | --- | ---: | --- |
| p5 | 208,793 | 151e2d4a19eadd08ad4022198757a264bee8fa01bad0a0d2a1146799265da077 | 2,780,609 | c919ee3d12d6b75fdfdbce3265f0ee95de05a0e7ed7a711e6e93e54c656f1b25 |
| p2 | 132,382 | e876892c88b1fa9f229667156060e82a8a2a2e5652493faabe5a3ab1eb389496 | 2,729,584 | ea840049394da710daf432a3d4f01790d1c6d8c2f4c6fbfd19be6690358a9537 |
| p0 | 148,792 | bea59aa0dbdd1529be56d44131134b989153f4a0ba9a506d53981d1d3b9f164f | 2,678,162 | f8d1240a239343285a2643eb5800234df57c3bc1ef0737823a12cce4238b74a0 |
| p3 | 161,097 | a7d08e5ee2f25b9f809cd070e87036b19ea3d327759a085dbb10ccadd30b45a5 | 2,625,911 | f246762f519dd613137df69f6f5f64c3db7d35357ff633745023a55fcf0e3202 |
| p4b | 160,046 | cfeb40c1aad550c9c4404cc2a7f80d535ad91e73e73c88cc679b4ac09cdf12e1 | 3,565,065 | 0fceceb2733bac98888419249c12e459f9e4ec00b2386beeb2743db91713c210 |
| w | 350,911 | 29628256abc6bcc9e1ce522da0f23b2bda288b56ac924636de2fe65e3e937232 | 2,944,867 | d6f41738989f792be027b20332f1c8c8892dd20728bafd36cb4a4fd368b25729 |

The original receipt IDs and hashes are kept for lineage; they are not Git
IDs of this port. The fixed port implementation digests are checked before
donor evaluation. The P5 cut now calls the public pinned one-read donor and
shares the unchanged cut primitives, so it does not pretend to be byte
identical to the original standalone P5 module.
The P2 provenance comparison includes exactly one graft-import reversal
and two reversals of the isolated delta default spelling.
The P0 cut uses the same bridge and preserves its typed ID/slot checks
and separate two-region and notch joins. The original P4 HOLD remains.

P3 checks its two continuous throat bounds and reconstructs the sealed
four-join physical parent in both domains. It retains the original
P4 HOLD and the P3/P5 visual holds.

The six-join prefix explicitly selects the resampled P4 view B. It derives
B in memory from the same pinned public vegetation: one synthetic
source vertex (5487) changes and retires. Original view A is unchanged
and remains on HOLD; there is no mode to weld A. The live compact slot
5487 is not that source vertex. Both A/B contact stencils, the old
five-join output, the protected suffix and the P3/P4/P5 visual holds
are preserved. No input override, file-path argument or output-directory
mode is part of this verifier.

The seven-join `w` prefix joins the first branch root (W), preserves its
five distal contacts and projects typed source identities without using
packed slot numbers as owner indices. Its local volume uses the bounded
`checks.volume6HexV1` field for the two exact cast ratios; the older wire
format and ambient integer policy are unchanged. W rebuilds the isolated
contact seal and checks the six-join physical-bin pin, not the complete
parent receipt. W94 remains on visual HOLD.

The selected lower joins are static evidence only. All other original
crossings are retained; P5's visual quality stays on HOLD. This does not bind
UVs, normals, materials or motion, change the application or SDK, render
anything, publish an asset, or sign off a flower or release. No new license
rights are implied. See the [code-only rights decision](../../tests/evidence/tickets/DEC-004/rights-policy-decision.md).
