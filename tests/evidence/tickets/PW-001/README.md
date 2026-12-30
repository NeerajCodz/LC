# PW-001 browser inventory capture

Use Node.js on the host being inventoried. Supply an installed, clean checkout at BAS-001 revision `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` and an explicit **new** output directory outside that checkout; its parent must already exist:

```sh
node path/to/PW-001/capture.mjs /path/to/baseline-checkout /path/to/new-output-directory
```

The capture refuses a different revision, dirty checkout, altered frozen inputs, or an existing output directory. It reads the lock, installed package metadata and browser registry, and invokes the checkout's installed Playwright CLI with `--version` and `install --list`. Nothing is downloaded. The list may include entries for other installs sharing the cache; it is not proof that a project can launch. Only recognized browser names and listed numeric builds or versions are retained, never raw CLI output, paths, or package references. Both the CLI and the probes inherit `PLAYWRIGHT_BROWSERS_PATH` if set; the receipt records only whether an override is present.

When the installed Playwright packages and CLI agree with the lock, the capture attempts two bare headless Playwright launches: desktop Chromium (the default bundled headless shell) and mobile WebKit. Set `PLAYWRIGHT_CHANNEL=chrome` only to record the configured desktop Chrome alternative; Playwright resolves and launches that channel itself, and no bundled registry build is attributed to Chrome. Each CLI invocation and probe has a 15-second subprocess deadline; browser launches also have a 10-second Playwright timeout. A probe is `observed` only after launch, `browser.version()`, and close succeed and yield a publishable numeric version. A missing executable or registry entry, package/CLI mismatch, unsupported channel, failure, or timeout is `not-run`, with a fixed reason and no raw diagnostics.

`browser-toolchain.json` separates the registry's expected build revision and version, the installed-list observation, and the actual launched browser's version. `project-matrix.json` records that probe outcome for each project alongside the frozen config and installed device descriptors. iPhone 13 is an emulation profile, not physical hardware, and the probe does not create a context or apply the profile. The existing `CI` value determines the recorded server reuse setting; no app, page, browser suite, or GPU check runs, and baseline compatibility remains `not-run`.

Fixture checks: `node --test tests/evidence/tickets/PW-001/capture.test.mjs`.

## Observed Windows inventory

The [toolchain receipt](windows-observation/browser-toolchain.json) and
[project matrix](windows-observation/project-matrix.json) were captured against a
clean BAS-001 checkout installed with the frozen lock on Windows x64, using
Node 24.16.0 and pnpm 10.28.2. The checkout used Git's CRLF representation;
the receipt keeps checkout hashes separate from canonical Git content.

Playwright `1.65.0-alpha-2026-10-08` listed Chromium headless build `1248`
and WebKit build `2373`. The bare launch probes reported Chromium
`156.0.8078.4` and WebKit `27.2`. The iPhone 13 profile is emulated. This
inventory does not execute either project's application tests.
