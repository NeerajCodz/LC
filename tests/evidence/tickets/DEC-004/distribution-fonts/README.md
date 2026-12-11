# DEC-004: frozen static font output evidence

Partial #59 evidence, not permission to distribute or a whole-site audit. This builds unchanged V1 `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, then compares the selected `.next/static` boundary to the input identities captured in `../artifacts/identifiers.json` (merged #585). No font, license body, or generated JavaScript/CSS is copied here: only paths, hashes, sizes, derived relationships, and build logs.

## Observed result

Two clean production builds completed, each generating 94 pages. Node v24.22.3 and pnpm 10.28.2, lockfile install with `--frozen-lockfile`; Next 16.3.4. Both builds contained 79 static files each, 44 emitted font files, 44 CSS font URL references, and 44 distinct font hashes. Font hashes, CSS references and notice matching were identical. Three generated manifest paths differ only in their build-ID directory; this is not whole-build reproducibility. `comparison.json` records those differences. All 44 font outputs match one of the prior imported CSS input edges byte-for-byte. There are no byte aliases in this result; synthetic alias tests verify that duplicates would be grouped by hash rather than collapsed by filename.

The two installed font packages' exact standalone LICENSE file bytes do **not** occur as entire files in this selected static output, and no notice-named candidate is present. This says nothing definitive about embedded/reformatted text, the server output, `public/`, hosting headers, deployment packaging or external attribution. It is not a finding that the deployed application violates a license, nor a legal-sufficiency test. A distribution review still needs to select the actual artifact boundary and ensure the applicable notices/terms accompany it. #59 remains open.

## Reproduction

Use a disposable frozen checkout, not a working user tree. Install with Node v24.22.3 and pnpm 10.28.2 using the frozen lockfile, including the existing checked postinstall. Do not modify tracked source. Run `pnpm build`, capture stdout/stderr and actual exit status. For a clean second build, remove **only that checkout's generated `.next`**, then repeat. This run used the cached pnpm 10.28.2 CLI directly on the second build. An overlapping invocation exited 1 at Next's build lock before compilation; it was not treated as a successful build or used for evidence. The original and subsequent clean build logs are retained here.

From this evidence directory:

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest -v test_capture.py
python capture.py --repo "$FROZEN" \
  --identifiers ../artifacts/identifiers.json \
  --build-exit "$EXIT_STATUS_FILE" --build-log "$BUILD_LOG" > /tmp/output.json
python -c "import json; a=json.load(open('output-repeat.json')); b=json.load(open('/tmp/output.json')); assert all(a['output'][k]==b['output'][k] for k in ('fonts','css_font_references','notices'))"
```

The scanner rejects tracked modifications, wrong baseline, mismatched input fingerprints, nonzero/incomplete build receipt, symlinks and missing/escaping CSS font targets. It records unmatched fonts explicitly, so a changed source set cannot be silently described as cleared. Eight unit tests cover alias/dedup, absent and escaping URLs, unmatched font bytes, exact notice matching versus filename inference, failed/incomplete builds and wrong source. This is a fixture scanner rather than a general CSS parser; unsupported remote/absolute font URLs fail instead of being assumed local. No browser, Playwright or GPU checks ran; no release or namespace publication occurred.
