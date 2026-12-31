# QA-M1 · Internal contract/workspace evidence

The four reports are fresh local observations on public source
`544f31bc97dabff39a127798f67f2729b9d36775`. The signoff indexes their exact bytes.
This candidate does not itself sign off the gate. An independent reviewer must
bind the exact candidate and the bounded verdict before any normal reviewed
merge. No external release, naming/access change, specimen verification, or
rights clearance follows.

## Replay

1. Use an isolated clean checkout at the recorded commit with full Git history
   and the public history object `8e143fbc5531ed5df3953d2fdfc14bc9f54ef710`
   available for TAX-001's preserved-source checks. Use Node 24, Python 3.10 or
   newer and the pinned pnpm. Set `TMPDIR` to a writable directory **outside**
   the checkout. The observed run used `CI=1 NO_COLOR=1`.
2. Run the literal frozen install and commands listed in
   [workspace-boundaries.json](workspace-boundaries.json), followed by the
   commands in [ir-validation.json](ir-validation.json). The detached replay
   from [node-import.json](node-import.json) is intentionally shared; neither
   original generator nor verifier takes a write option in this run.
3. Stage the precise June 2026 WFO ZIP from the approved publisher record or an
   existing verified cache as `dist/taxonomy/wfo_plantlist_2026-06.zip`. Verify
   its byte length, MD5 and SHA-256 before running
   [taxonomy-traceability.json](taxonomy-traceability.json)'s commands. Both
   real-parity commands must report one pass and zero skips; leaving out the
   input environment variables does not pass this gate.
4. Confirm the tracked input/fixture bytes retain their pins. For each
   `references` entry, resolve `sourceCommit:path` to its reported Git blob
   and hash the blob's raw bytes with SHA-256. Treat any unrun required command,
   absent exact input, or mismatch as a blocker rather than a pass.

Command records give exact invocations, exit codes and per-stream byte counts
and hashes (combined for the original install capture). Small safe streams are
included inline; larger streams are represented by computed summaries and
hashes. The unredacted streams are for local independent review only, not
repository artifacts. Timings, temp locations and console formatting may
change on replay; compare assertions, staged/fixture hashes, catalog output
hashes and the dependency graph, not timing-bearing raw streams. No raw source
ZIP, index, private capture or output model is a tracked gate artifact.
