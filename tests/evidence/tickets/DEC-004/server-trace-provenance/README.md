# DEC-004 selected server-trace provenance

Partial #59 evidence only. The claim is **build-traced runtime dependency**, not deployed/shipped inclusion, complete source attribution, legal compliance or permission to redistribute. No runtime files, binary dependencies, notice bodies, assets or private capture material are copied here. The application is unchanged.

## Boundary and observations

The scanner reads the existing unchanged frozen `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` production build used by [#590](https://github.com/NeerajCodz/LC/pull/590). That independently reviewed build produced 94 pages with Node 24.22.3, pnpm 10.28.2 and Next 16.3.4; its build receipts remain in `../distribution-fonts/`. This slice did not run a new build. It captures all ten emitted trace-manifest identities and examines three representatives: Next server (937 references), root page (122), flower route (130).

Their union resolves to 961 distinct physical paths: 947 files and 14 directory references. All file bytes have size and SHA-256 identities; directory references have **no content hash or recursive-inclusion claim**. Lexical trace references are preserved alongside canonical paths, so multiple symlink aliases remain visible rather than inflating the distinct-file count. References and symlinks must resolve within the frozen checkout; missing or escaping inputs fail. This is a Linux/pnpm build observation, not a portable deployment recipe.

Nearest physical package metadata is recorded for 42 metadata files, not asserted as ownership of every bundled line. Twenty-six have incomplete name/version fields; they remain unresolved instead of inheriting Next's version. Thirty-seven separately located notice-file identities were observed at those metadata roots. Discovery is intentionally limited to direct filenames matching LICENSE/LICENCE/NOTICE/COPYING/COPYRIGHT variants; it is not a complete license search. None of the three trace lists includes a notice-named entry. **No `.next/standalone` exists**, so neither the traces nor absence of notices from them establishes what a real deployment includes. Embedded notices, differently named files, hosting packaging, containers and client bundles are outside this observation.

## Verification

Nine scoped tests pass: actual file/package/notice identity, directory boundary, missing file, escaping path, duplicate reference, unresolved version, mutated metadata/file rejection, absent notice and escaping symlink. Controls use synthetic temporary files, not modified dependency installations. Two fresh scanner processes reproduced byte-identical receipts on the same unchanged build. This proves scanner replay, not cross-build reproducibility. Root `npm test` was attempted in the isolated evidence checkout and stopped with `tsx: not found` (exit 127); no full-suite pass is claimed. Browser, GPU and Playwright checks were not run and are unrelated to this metadata-only slice.

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest -v test_capture.py
python capture.py --repo "$FROZEN" > /tmp/server-traces.json
python capture.py --repo "$FROZEN" --expected /tmp/server-traces.json > /tmp/server-traces-repeat.json
cmp /tmp/server-traces.json /tmp/server-traces-repeat.json
```

A fresh frozen build can legitimately change build-related bytes; do not overwrite a historical receipt merely to force equality. Record source/toolchain and actual output changes separately. `receipt.json` deliberately contains paths and hashes rather than source contents. Package metadata `license` strings are declarations only, not clearance. #59 remains open for other artifact classes, contributor permissions, actual distributable boundaries and required attribution decisions.
