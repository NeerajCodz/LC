# BAS-004 rights audit receipt

Frozen revision: `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`. The scope is tracked blobs at that revision and observed manifests/notices in the corresponding pnpm 10.28.2 virtual store. The full matrix, artifact-to-source graph and blocker handoff are retained in access-controlled evidence, not in this repository. The archive SHA-256 is `0b2ddd5bb2a477b5edc3ced91d665d828d00dde5e555089c74256ec3e066c2a8`. No capture, model or source image is part of this receipt.

## Replay

Inside a clone containing the baseline Git object, install Python 3 and PyYAML. Use a separate pnpm virtual store installed from the frozen lockfile. Do not use an arbitrary current install. Preserve the result in an access-controlled directory outside the public checkout:

```sh
umask 077
python3 tests/evidence/tickets/BAS-004/inventory.py --virtual-store /path/to/frozen/node_modules/.pnpm > /private/location/inventory.json
```

The scanner reads blobs via Git, never follows working-tree links, hashes each blob, and records named notices, package manifests and line locations of text markers. Reference occurrence hashes point back to their baseline path and line, not copied media. It records importers, snapshot edges, optional paths, package metadata and observed installed versions. Filename and marker detection are heuristics, not legal analysis. Machine/platform/package installation differences can change the installed evidence and therefore its digest.

| Verification at frozen baseline | Observed |
|---|---:|
| Tracked blobs scanned | 783 |
| Resolved package identities / snapshot variants | 526 / 526 |
| Exact installed identity matches / unverified | 423 / 103 |
| URL occurrences in scanned source, including non-botanical references | 368 |

Inventory JSON SHA-256 on the audited install: `5691b73148b8a2dc07acfb9f3db1e0c62e5620dba4462ae468cffdd654895b56`. No tracked filename matched the notice-name scan; six tracked files contained rights-text markers. Neither observation resolves ownership. Unmatched/optional packages, unrecorded tools, contributor grants and input/output rights remain explicit unknowns. DEC-004 must decide source, asset, capture and documentation policy; QA-M0 must not treat the audit as publication permission. No browser, GPU or product runtime was run.
