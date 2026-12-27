# PW-002 production browser ledger

This is an offline reconciliation tool for the isolated production baseline in
[#120](https://github.com/NeerajCodz/LC/issues/120). It does not start the app or a
browser, run or change Playwright, or publish evidence. The development-only
inspection cases and pixel evidence in [#121](https://github.com/NeerajCodz/LC/issues/121)
are separate.

## Inputs and output

In the frozen baseline checkout, save the complete `--list` output from
`scripts/test-browser-isolated.ts` with `--project=desktop` or `--project=mobile`
and no `--grep`. Repeat for the other project. For each project, pair its list
with the `summary.json` from the **initial**, unfiltered isolated production run
for the same revision and project. The listing must be the runner's JSON case
array, not raw Playwright JSON or npm's command banner. Keep both inputs private.

From the tool checkout, run:

```sh
node tests/evidence/tickets/PW-002/reconcile.mjs \
  --listing /path/to/private/desktop-list.json \
  --summary /path/to/private/isolated-production-123/summary.json \
  > desktop-case-ledger.json
```

Repeat with the mobile listing and summary. If the frozen runner captured both
projects in a single invocation, use the matching combined listing and summary.
Keep the original IDs: Playwright can give both project rows the same listing ID,
even when the runner filters the list to mobile. The ledger matches each summary
row to the exact listed project, file, title and ID, checks the isolated report's
project-specific identity, and retains the original listing ID.
Named reports must be regular files beside the summary and match the project;
the runner's absolute report paths must still point there. Read a settled
summary snapshot: the runner rewrites it as cases finish. When no case has a
summary row yet, an explicit `[]` summary in a separate staging location
accounts for the listed cases as `not-run` without altering runner output.

The tool writes only the ledger to stdout. Exit `0` means all supplied cases
are accounted for, **not** that they passed. Exit `2` emits a valid
`not-complete` ledger with missing, unstarted or aborted cases marked `not-run`.
Exit `1` rejects inconsistent or missing inputs and emits no ledger. Extra files
not named in the summary cannot establish a result, even if a report is already
on disk. The separate case and project counts describe only the supplied list;
the tool cannot tell whether the listing was filtered. A full listing for each
project, supplied separately or together, and its provenance are needed for the
production baseline.

The initial result retains the process exit, report's four Playwright outcome
counts, error count, expected status and worker attempts with retry indexes.
An expected failure counts as `pass` under Playwright's expectation, while an
unexpected failure, skip or flaky result remains visible. An interrupted or
unstarted case is not a pass. If a browser or the correct server is known
unavailable before execution, record that as `not-run` with its reason in the
separate environment evidence. Diagnose failures within an executed report
from its original logs; the ledger does not guess infrastructure causes.
Keep any diagnostic rerun in a separate directory with its reason and result;
never add it to the initial summary or use it to replace an initial result.

SHA-256 digests identify the exact input files. Report names and trace paths
are relative to the summary directory; a `null` trace path means there was no
safe case-relative path to emit. These are references, not verification of the
trace contents. Raw reports, traces, screenshots, logs and absolute paths stay
private. Keep the unchanged originals for failure and rerun review. Record the
actual source revision, browser/tool versions, host and project profile,
port-1607 production server mode and command outcomes separately; this ledger
alone does not establish any of them. The mobile project is emulated, not a
physical-device performance measurement.

Offline fixture checks: `node --test tests/evidence/tickets/PW-002/reconcile.test.mjs`.
