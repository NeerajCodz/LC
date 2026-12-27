# GPU-001 · Native adapter inventory

[Issue #84](https://github.com/NeerajCodz/LC/issues/84) tracks the adapter and fallback inventory. This collector runs the installed `vgpu` diagnostic and a separate, adapter-only native query. It does not run Living Colors shaders, start the app, exercise its fallback, open a browser, or measure performance. It does not certify any capability or target class.

## Capture

Use a separate, clean checkout of [BAS-001](../BAS-001/README.md) at `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` with its frozen lockfile dependencies already installed. BAS-001 used Node `24.22.3` and the project specifies pnpm `10.28.2`; the report records the actual Node version separately. The collector checks the commit, tree, clean worktree, package, lockfile and catalog hashes, and the actual installed `vgpu` version. It records both checkout and BAS-001 hashes so a clean CRLF checkout is identifiable. It does not install packages or enable lifecycle scripts.

From the checkout containing this collector, with the network disconnected and a local display if applicable:

```sh
private=$(mktemp -d)
node tests/evidence/tickets/GPU-001/capture.mjs /path/to/installed/BAS-001 "$private/run"
```

The output must be a new directory under an existing private parent outside Git checkouts. On Windows use a parent already protected by the appropriate ACL. Exit zero from the collector means it wrote the evidence, not that either probe passed.

The doctor subcommand and arguments are those of `pnpm exec vgpu doctor --pretty`. The collector executes the checkout's installed `vgpu` bin with Node directly instead of going through a package manager or a PATH shim. The recorded Node `--import data:text/javascript,delete%20globalThis.fetch` disables the pinned doctor's automatic Dawn download if no usable local binary is found. This does not replace the CLI or change its stdout, stderr, exit status, or diagnostic logic. Its built-in 16×16 smoke render is a native runtime diagnostic only; it does not exercise Living Colors WGSL. Do not install Dawn or a software renderer just to make a failed capture pass.

## Reading the evidence

| Artifact | Contents |
| --- | --- |
| `vgpu-doctor.stdout`, `vgpu-doctor.stderr`, `vgpu-doctor.exit` | Separate, byte-for-byte streams and numeric process status. `null` in `.exit` means no numeric exit status; see the signal or spawn error in the report. Empty streams are valid. |
| `native-query.stdout`, `native-query.stderr`, `native-query.exit` | Separate streams and status from the native `requestAdapter` process. Each probe has a 30-second bound; if interrupted, the streams are only the bytes written before interruption. |
| `adapter-report.json` | Source hashes, actual runtime and available OS metadata, exact doctor invocation, adapter result and query limits. App fallback, pinned software context, port `1607`, BAS-001 catalog and quality labels are source context, not observations of the running app. |
| `device-matrix.json` | Separate rows for the native Node result and the required physical-device and browser classes. No browser or device emulation is run; a native adapter (including a CPU/software one) is not physical-device or browser evidence. |

The supplemental query calls `requestAdapter` on stock `webgpu@0.4.0` (Dawn), the binding already installed under `vgpu`’s dependency chain. It follows the platform defaults and `VGPU_DAWN_FLAGS` used by `vgpu` for the initial stock request, but does not load override or cached Dawn binaries, install anything, request a device, or perform a software-renderer retry. The doctor can use a different locally available backend or adapter, so its smoke result and the stock adapter result are not interchangeable. The report preserves a resolved `null` (`no-adapter`), explicit permission denial, other errors, and an unavailable native API as different outcomes. A doctor render failure does not by itself identify the outcome of `requestAdapter`. No absent, denied, or failed adapter query yields feature or limit data.

On a returned adapter, feature names and numeric limits come from the adapter API. `null` denotes a property not exposed, not obtainable, or intentionally omitted from public-safe metadata. An observed empty feature set is distinct from an unavailable set. Timestamp support is the presence of the `timestamp-query` feature, not a timing result. The adapter API does not enumerate supported texture formats or their usages; none are assumed or tested. The adapter can report a fallback flag or identify itself as software; neither the absence of such a marker nor the OS controller inventory establishes physical provenance. OS-reported GPU models, vendors and driver versions are not matched to the selected Dawn adapter, and are kept separate from the adapter's own reported identity. App CPU/WebGL fallback remains **source-declared**, not observed, regardless of the native results.

## Observed Windows inventory

The [adapter report](windows-observation/adapter-report.json) and
[device matrix](windows-observation/device-matrix.json) use the frozen BAS-001
checkout with pnpm 10.28.2, Node 24.16.0, and installed `vgpu` 0.4.1. The
doctor exited zero after its 16×16 smoke render. The separate Dawn query
returned an NVIDIA GeForce RTX 3050 6GB Laptop GPU adapter and reported
`timestamp-query`. This collector did not run LC shaders, the application,
or the browser suite.

The [public diagnostic](windows-observation/vgpu-doctor.stdout.redacted.txt)
replaces only the two absolute local paths on the `binary-resolution` line.
The original streams and exit records named in the adapter report were
retained outside Git. The unedited doctor stdout SHA-256 is
`fa8bb670ff539b466b73cc5624bcf3c6bbbcd4799abf18c8fc7a9c682982ea26`.
The other three output streams were empty. The doctor's adapter type and the
unprobed target classes remain explicitly unverified.

A separate exact `pnpm exec vgpu doctor --pretty` invocation used the pinned
installation and a deliberately empty relative `VGPU_CACHE_DIR` value
(`lc-gpu-001-empty-cache`). It exited `0` with empty stderr and repeated the
D3D12 smoke result. Its [unedited stdout](windows-observation/vgpu-doctor.stdout.txt)
contains the frozen worktree install path, not a user-profile path. The
SHA-256 is `7955688f4633f3c95eb27a8381edeefe05173d982364f899373c498115a2ba4c`.
The original collector run and its distinct path-redacted public copy are
unchanged.

In a separate [frozen browser observation](windows-observation/fallback-observation.json),
production trace snapshots show both tissue and lighting selecting `webgl`
when the existing test disabled `navigator.gpu`. Both cases failed their
later frame or pixel checks. This establishes fallback selection, not
successful flower rendering or a Playwright pass.

## Handling public copies

Keep every original stream and exit file in the private capture directory. Review all artifacts before publication; raw diagnostics can contain local package, cache, display or driver paths. Withhold a stream or redact only the public copy as necessary. In the published evidence identify the exact file(s), what was removed or withheld and why, whether the originals were preserved outside the repository, and any exit/signal or capture limit. Never describe a redacted copy as complete or unedited or publish an unsanitized machine path. The structured report intentionally excludes hostnames, serial numbers, user paths and raw exception messages; it still requires review of model and driver labels.

Run the focused device-independent tests without installing dependencies or touching any adapter:

```sh
node --test tests/evidence/tickets/GPU-001/capture.test.mjs
```
