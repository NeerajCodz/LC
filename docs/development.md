# Development and verification

## Documentation maintenance

Use the [documentation index](README.md) to find flower research, specimen implementation guides, shared architecture, plans and validation records. Keep botanical sources in `research/<flower>.md` and implementation guidance in `specimens/<flower>.md`; pair the two with relative links. Store measurement artifacts under `validation/data/`, beside their linked historical records in `validation/`. Preserve source dates, provenance, authored choices and unavailable checks when moving or updating evidence.

Run `npm run docs:check` after documentation changes. It checks local Markdown link targets and research/specimen companions. It does not fetch external sources or certify their scientific claims. Keep `AGENTS.md` as the sole agent instruction file.

## Specimen verification suites

`bat-flower.spec.ts`, `jade-vine.spec.ts`, `kangaroo-paw.spec.ts`, `nigella.spec.ts` and `borage.spec.ts` exercise Black Bat Flower (`Tacca chantrieri`), Jade Vine (`Strongylodon macrobotrys`), Red Kangaroo Paw (`Anigozanthos manglesii`), Love-in-a-Mist (`Nigella damascena`) and Borage (`Borago officinalis`) through specimen bloom, macro physics, pulse, pause, reduced motion, themes, collection search, canonical redirects and garden selection with WebGPU disabled. `five-new-inspection.spec.ts` captures seven-view specimen and overview anatomy boards for all five species on `/dev/inspection/` when `DEV_INSPECTION=1` (optionally filtered with `SPECIMENS_TO_INSPECT`), alongside their dedicated `*-specimen.test.ts` geometry, portrait, tissue, overview and wind suites.

`gloriosa.spec.ts` exercises Gloriosa Lily (`Gloriosa superba`) through specimen bloom, macro physics, pulse, pause, reduced motion, themes, collection search, canonical redirect and garden selection. `gloriosa-inspection.spec.ts` captures its seven-view specimen and overview anatomy boards on `/dev/inspection/` when `DEV_INSPECTION=1`.

`distinct-floral-forms.spec.ts` exercises Trillium, Datura, Giant Allium, Rosemary Grevillea and Yellow Slipperwort through controls, themes, search, focused physics and both garden layouts. `distinct-floral-forms-inspection.spec.ts` captures their seven-view specimen/overview boards on Chromium and mobile WebKit. The corresponding dynamics suite uses actual transformed cages at both node ceilings. The [historical validation record](validation/distinct-floral-forms-validation.md) separates checks from authored mechanics; its measurements and results describe the original PR, not this revision. Direct overview floral shells default to four axial intervals; explicit landmarks/minima and leaves retain their samples, and selected/focused tiers remain unchanged. `overview-tessellation.test.ts` and the complete overview census enforce those limits.

`five-floral-forms.spec.ts` exercises Gazania, Salvia, Nicotiana, Lantana and
Echinacea through specimen controls, themes, search and garden selection on both
browser projects. `five-floral-forms-inspection.spec.ts` captures seven anatomical
poses at specimen/overview detail. The corresponding model registry and dynamics
tests use actual transformed cages. The [batch record](validation/five-floral-forms-validation.md)
separates evidence from authored anatomy and unmeasured mechanics. The CPU
benchmark accepts these five slugs; rendering measurements use the existing
species-filtered production benchmark on port 1607.

`cymes-and-spikes.spec.ts` covers the Lupine, Hollyhock, Crown Imperial, Tuberose,
Ixora, Pentas, Torenia, Lobelia, Hoya and Impatiens routes, controls, retained
rendering, search and garden selection. `cymes-and-spikes-inspection.spec.ts`
captures seven caption-free anatomical views of each plus Rose and Fuchsia, including the
actual low/medium geometry tier on mobile WebKit. The contact sheet uses a
1600-by-1100 inspection viewport at device scale 1. This keeps the wide contact
sheet and normal trace captures at CSS resolution rather than enlarging an
already capped WebGL image. Public route tests retain the configured phone
viewport and device scale. Inspection also uses the actual device's capped renderer clock, GPU
pacing and pixel budget, independently of its geometry-tier selector. An explicit
one-times DPR ceiling preserves the contact sheet's original resolution on desktop.
The fixture initially follows the detected device: low/medium on constrained
devices and high/ultra on standard devices. Its selector permits an explicit
override in either direction; overview geometry stays at overview. The startup
browser regression checks the first seven tile qualities before manual input,
both overrides, rendered pixels and renderer errors.
It also checks the native drawing buffer, capture density and unchanged mobile
WebKit user agent, touch and coarse-pointer signals. The pixel/error/context-loss
criteria and flower geometry tiers are unchanged.

Inspection checks separate client startup, scene readiness and pixels. After
navigation, `expectInspectionLoaded` waits up to 60 seconds for the actual heading
and three controls, without waiting for an initial draw. After selection,
`expectInspectionReady` waits for every mounted tile's existing SceneReady
boundary. The unchanged pixel predicate then samples eight frames within its
20-second deadline. Tile readiness resets on species/quality/study changes and
renderer teardown; it never replaces pixel or renderer-error assertions.
`inspection-readiness.spec.ts` verifies native draw activity, retained canvases,
revisits and explicit fallback/keyboard retry. See the
[validation record](validation/cymes-and-spikes-validation.md) for evidence and limits.

Fritillaria's optional **Bell interior study** and Hoya/Torenia's **Single-floret study**
switch the seven standard tiles to two targeted views and back. They frame real
single-flower surface and organ bounds while rendering the complete plant. They
do not hide surrounding anatomy or change geometry, materials or bloom semantics.
`inspection-studies.test.ts` checks transformed camera axes and bounds at every
tier; separate browser cases inspect axial/oblique bell interiors and a full/bud
Hoya or Torenia floret with the same caption-free pixel and renderer-error checks.
The development-only **Inspection palette** control passes an optional coral tint
through the real Flower API. `torenia-color-inspection.spec.ts` compares actual
upper-fan pixels before tinting and after botanical-palette recovery, while
asserting that the canvas remains retained and the renderer stays healthy.

`cymes-and-spikes-dynamics.test.ts` exercises actual transformed contact cages at
both node budgets. `cymes-and-spikes-attachments.test.ts` checks positive axes
carried once by identity clusters as well as lower insertions bridged through
the stem attachment path. Torenia's dedicated hit/probe/state tests use generated
inner-face topology, actual mouth occluders and independent stigma state. Its
explicit reset counter is separate from ordinary click pulses.

`floral-forms-inspection.spec.ts` adds Rose and the Pansy, African Violet,
Bluebell, Hyacinth, Amaryllis, Canna, Agapanthus, Wisteria, Bottlebrush and
Scabiosa seven-view boards. `floral-forms.spec.ts` checks their public routes,
focused physics lifecycle, pulses, bloom, themes, search and selected garden,
plus tall portrait fog and macro restoration. The corresponding specimen tests,
`floral-forms-dynamics.test.ts`, real stalk/junction tests and portrait tests check
the production geometry and transformations. The [validation record](validation/floral-forms-validation.md)
separates anatomical evidence, authored mechanics, visual refinements and measured
costs. Use the same isolated browser runner and port 1607 described below.

`garden-overview-inspection.spec.ts` derives its seven-view coverage from the
dedicated catalog specimens. Inspect deeply cut foliage as well as heads when
changing overview resolution. `surface-batch.test.ts` checks independent cluster
poses, bloom/pressure normals, animated bounds and matching shadow deformation;
the native shader suite remains the authority for whole-garden indexed inputs
and draw calls. The rendering cost sampler warms each view independently and
reports approximate advance cadence with active solver progress; its live timing
counters become EWMAs after sixty calls.

`next-ten-inspection.spec.ts` covers Rose plus Ranunculus, Anemone, Crocus, Freesia,
Lisianthus, Camellia, Magnolia, Gardenia, Nasturtium and Cosmos. Use
`DEV_INSPECTION=1` on a development port-1607 server and optionally filter with
`SPECIMENS_TO_INSPECT`. `next-ten-specimens.spec.ts` exercises actual pixels,
macro cage retention, pulse, pause, reduced motion, bloom, themes, search and
selected garden rendering for all ten. Their geometry, arrangement and transformed
contact tests are in the corresponding `*-specimen.test.ts` files and
`next-ten-specimen-dynamics.test.ts` / `flower-head-pose.test.ts`.

`garden-overview.test.ts` checks the distant garden tier across classical petals and dense organ prototypes. Overview retains all authored organ counts and sealed bloom geometry; selected specimens restore their original detail. `shader-reuse.spec.ts` counts native submitted vertices at exact render boundaries, detects duplicate live shader sources and spontaneous context loss, and checks actual garden/selected pixels through resize.

`ten-specimen-geometry.test.ts` checks all ten recent models, their defining organs and sealed dense-floret prototypes. `ten-specimen-dynamics.test.ts` stresses transformed/pinned cages at both budgets; `ten-specimen-arrangement.test.ts` checks assembled dorsal orientation, the ascending Delphinium spur and Zinnia peduncle clearance. `botanical-blades.test.ts` / `specimen-tissue.test.ts` verify continuous palmate surfaces, required color attributes, distinct tissue channels and independent leaf pigments.

The material regression also compares shader source across organ/tissue combinations, preserves Zinnia's bicolored calyx program, and verifies independent species/region/scatter and blade pigment uniforms. Shared program keys must never merge different source code or embed per-material colors as shared GLSL literals.

`ten-specimens.spec.ts` covers rendered pixels, bloom, themes, collection/search, both garden layouts and focused physics lifecycle. `DEV_INSPECTION=1` enables `ten-specimen-inspection.spec.ts`; `SPECIMENS_TO_INSPECT` optionally filters its comma-separated slugs. Inspect the seven-view captures against Rose and the dossiers; keep images/logs in ignored outputs. Rendering and CPU drivers accept the new slugs as comma-separated filters. See [measured validation](validation/ten-specimens-validation.md).

Project LC's mission is to bring every single flower in the world to life in 3D. Living Colors is its standalone Next.js App Router application, with a catalog that grows as specimens are developed. [README](../README.md) documents the rendering architecture and Flower API; [AGENTS.md](../AGENTS.md) holds the project brief and coding requirements. Botanical changes should follow the [reference notes](botanical-references.md) and [wind/contact model](architecture/wind-and-contact.md).

## Local setup

Use Node.js 22.12 or newer. The checked-in lockfile uses pnpm 10.28.2:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

The npm quick start also works:

```bash
npm install
npm run dev
```

Open [http://localhost:1607/](http://localhost:1607/). Development, production, and Playwright all use **1607**. If it is occupied, inspect/reuse the app already running there, or stop that app before switching development/production modes. Do not fall back to another port. Keep the pnpm lockfile as the repository's canonical dependency lockfile.

```bash
npm run build
npm start
```

`next start` requires a completed build. Production excludes `/dev/inspection/`. The app needs no secrets, database, external font request, or downloaded flower asset. WebGL 2 enables interactive specimens when available, including software-rendered contexts; unavailable contexts retain the non-interactive catalog and route content. WebGPU is optional at runtime.

### Private Blender packed materials

Use the [local master runner](../pipelines/blender/scripts/run_master.py) with
Blender 4.5.18 LTS (build `4b433dc91dcc`). To pack textures, supply both
`--texture-manifest` and `--texture-manifest-sha256`. Use an operator-approved
absolute `--input-root`; pass exact relative paths inside it for the Core v2
descriptor, binary payload, `.json` manifest and `.png` inputs. Pin the exact
descriptor and payload bytes with `--descriptor-sha256` and `--payload-sha256`,
and the exact manifest bytes with `--texture-manifest-sha256`. All digests are
lowercase SHA-256. Choose a new local `.blend` outside the input root for `--output`.

The manifest is a UTF-8 JSON object with `schema` set to
`lc.blender.texture-manifest.v1` and a `textures` array. Include exactly one row
per distinct authored texture reference, using only `ref`, `role`, `file`
(relative PNG path), `bytes` (exact byte count) and `sha256` (exact PNG digest).
Use unique PNG digests and the authored roles: `baseColor` (sRGB) or `roughness`
(Non-Color). Use trusted 8-bit RGB or RGBA PNGs, non-interlaced, 1–256 pixels per
side, with only `IHDR`, `IDAT` and `IEND` chunks. The limits are 32 KiB for the
manifest, 1–32 textures, 512 KiB per PNG, and 4 MiB and 1,048,576 pixels across
all PNGs.

The runner packs the exact PNG bytes and verifies the saved shader links and
images in a fresh Blender process without the original texture paths. Packed
builds and reopens use Blender's bundled color-management configuration instead
of ambient OpenColorIO overrides. Omit both flags to keep the default
metadata-only, unbound materials. Only packed mode rejects `--cache-root`. Use
authorized local inputs only; this workflow does not grant publication rights
or establish QA acceptance.

From the repository root, run the opt-in native test with a local Blender
executable. It uses the frozen synthetic fan fixtures from Git and makes tiny
original PNGs in a temporary directory.

```powershell
$env:BLENDER_PATH = 'C:\path\to\blender.exe'
python -B -m unittest discover -s tests/blender -p test_master_packed_materials.py
```

## Private V2 collection and Rose preview

The opt-in `apps/web` home (`/`) stays metadata-only. `/gallery/` shows the same
authored collection and adds one static 3D preview on pages that include Rose.
The preview loads only when its pane comes into view. Once mounted, its canvas
stays mounted offscreen without drawing. Other entries remain metadata-only;
this is not a full-catalog 3D viewer or a garden.

Both routes use native GET search (`q`) across authored slugs, display names,
scientific labels, and family labels. Pagination uses the `page` URL parameter
and keeps the search query. Search and pagination work without JavaScript. The
scientific and family labels are authored catalog metadata, not reviewed
taxonomic identities.

Rose is the only interactive study. The exact home alias `/?flower=rose` redirects to [the Rose study](http://localhost:1607/flower/rose/), which shows seed `1234` at three fixed bloom stages (bud, half-open, and open). The study opens in the full view; **Rose close-up** switches to a fixed view of the flower crown at any stage. Retrying 3D rendering keeps the selected stage and view. Other collection entries have no specimen routes. The preview offers no profiles or downloads and does not provide legacy viewer or garden parity.

The default root app and its commands are unchanged. The candidate binds to `127.0.0.1:1607`; stop the root app before starting the candidate, and don't run both on port 1607.

From the repository root, use the pinned pnpm version from [Local setup](#local-setup). Run `pnpm v2:web:dev` for development, or build and start the production-mode candidate:

```bash
pnpm v2:web:build
pnpm v2:web:start
```

With the candidate running and Playwright browsers installed, run its separate browser suite from the repository root:

```bash
LC_WEB_TEST_BASE_URL=http://localhost:1607 pnpm exec playwright test --config apps/web/tests/playwright.config.ts --workers=1
```

This preview is not a deployment or evidence of parity with the existing app. [#159](https://github.com/NeerajCodz/LC/issues/159) remains the cutover gate.

The private Three workspace host, `createRoseStudyHost()` from `@lc/three/rose`,
defaults to `rooted`, with the cut stem base at the origin. Pass
`{ origin: "head" }` to put the head collar at the origin instead. Both modes
use authored design metres and preserve the baked tilt. The V2 preview and
the CLI's `.lcrose` and GLB outputs remain rooted.

### Generate a private Rose candidate

With the private `lc` CLI installed on Node.js 24, choose a new `.lcrose` file
in an existing local directory outside your project and installed packages.
Keep that directory and its ancestors under your control while the command runs.

```bash
lc generate rose --seed 1234 --stage opening --quality authored-static \
  --out /absolute/path/to/output/rose-opening.lcrose --json
```

Choose `bud`, `opening`, or `open` for one static pose. Generation is always
offline and never overwrites a file. The JSON receipt includes the file's
SHA-256. The output is a private candidate, not a reviewed release, a public
format, or a GLB or Blender export. This command does not render an image or
require Blender.

### Export a private static Rose GLB

With the private `lc` CLI installed on Node.js 24, choose a new `.glb` file
in an existing local directory outside your project and installed packages.
Keep that directory and its ancestors under your control while the command runs.

```bash
lc export rose --format glb --seed 1234 --stage open --quality authored-static \
  --out /absolute/path/to/output/rose-open.glb --json
```

Only this Rose seed, stage, and quality are supported. The command runs offline
with or without `--offline`, does not need a renderer or Blender, and never
overwrites a file. The JSON receipt reports the file's SHA-256 and byte length,
the installed Rose source fingerprint, and the export's capabilities.

The GLB preserves the original open pose and organ hierarchy. It approximates
the authored pigments with opaque vertex colors, not the preview's tissue
shading. It has no UVs, textures, tangents, translucency, or animation. This is
a private local export, not a reviewed release or a claim of Blender or
cross-viewer parity.

### Render a private Rose reference PNG

With the private `lc` CLI installed on Node.js 24, run `lc render --help` for
the supported recipe. Supply the absolute path to your trusted local Blender
4.5.18 LTS executable (build `4b433dc91dcc`). Choose a new `.png` file in an
existing local directory outside your project and installed packages. Keep that
directory and its ancestors under your control while the command runs.

```bash
lc render rose --seed 1234 --stage open --quality authored-static \
  --camera front --light neutral --resolution 256x256 --device cpu \
  --blender /absolute/path/to/blender \
  --out /absolute/path/to/output/rose-open.png --json
```

This command renders only the authored open Rose at seed `1234`, with the fixed
front camera and neutral light at 256 × 256. It uses Cycles on CPU with 16
samples and a transparent background. It runs offline with or without
`--offline`, never overwrites an existing file, and does not search `PATH`,
install Blender, or switch devices. The JSON receipt distinguishes the
requested camera, light, resolution, and device from the actual Blender
version, build, engine, scene settings, and decoded foreground pixel count.
It also records the installed Rose source fingerprint and the GLB and PNG
SHA-256 digests.

`DCC_REQUIRED` means the Blender path was omitted or unusable.
`DCC_INCOMPATIBLE` means the executable did not report the required build and
version. `DEVICE_UNAVAILABLE` means the requested device is not available for
this recipe; GPU requests never fall back to CPU. `RENDER_FAILED` means
rendering or checking the image failed before publishing it. If the pinned
Blender is unavailable, `lc generate rose` and `lc export rose` still work
without it, but neither produces an image.

The PNG is a private reference rendered from the static GLB's opaque vertex
colors, not from the preview's tissue shading. It is not a reviewed release,
an appearance sign-off, or evidence of cinematic or GPU capability. Do not
expect byte-identical PNGs across invocations or machines.

The scoped CLI tests run without Blender by default. From the repository root,
set the opt-in path to exercise the real executable:

```powershell
$env:LC_ROSE_TEST_BLENDER = 'C:\path\to\blender.exe'
node --test tests/cli/rose-render.test.mjs
```

To also check an incompatible version probe, set
`LC_ROSE_TEST_INCOMPATIBLE_BLENDER` to a trusted absolute executable path for
another Blender build or to a local Node.js executable. That executable is
only used to test refusal, never as a renderer.

## Commands

| Command                 | Purpose                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `npm run typecheck`     | TypeScript checks, including GPU `.mts` test sources.                                       |
| `npm run lint`          | Next.js / React / TypeScript lint rules.                                                    |
| `npm test`              | Deterministic geometry, Lotus anatomy, bloom/spring invariants, and Canvas event lifecycle. |
| `npm run check:shaders` | Real-device WGSL validation for tissue and HDR studio programs.                             |
| `npm run test:gpu`      | Render/readback tests comparing tissue and HDR output to numerical references.              |
| `npm run test:browser`  | Playwright desktop Chromium and mobile WebKit scenarios.                                    |
| `npm run build`         | Production compilation and route generation.                                                |

For GPU diagnostics and the installed vgpu API:

```bash
npx vgpu doctor --pretty
npx vgpu docs ls /guides
npx vgpu docs cat Target
```

Shader/device checks need a working WebGPU adapter even though the deployed application can fall back to WebGL. Report unavailable hardware checks rather than treating them as passing.

## Browser checks

Install Playwright browsers once, then run scenarios:

```bash
npx playwright install chromium webkit
npm run test:browser
```

On Windows, an installed Google Chrome can run the desktop suite without a separate Chromium download:

```powershell
$env:PLAYWRIGHT_CHANNEL = 'chrome'
pnpm exec playwright test --project=desktop --workers=1
```

The mobile project still requires Playwright WebKit. The test tooling is pinned to `1.65.0-alpha-2026-10-08`, with WebKit build 2373, because Windows WebKit 2359 in Playwright 1.63 produces blank WebGL captures after drawing-buffer resize. The [upstream fix](https://github.com/WebKit/WebKit/pull/75957) repairs native display-buffer readiness; the app does not reset contexts or change its rendering stack to work around it. Keep this exact tooling pin until a stable Playwright release includes that fix. Reinstall WebKit after changing the test dependency. `webgl-resize.spec.ts` checks the native compositor with a plain WebGL 2 control before and after resize; `shader-reuse.spec.ts` checks actual garden and close-up screenshots, shader reuse, atlas sampling and submitted geometry budgets.

The config starts the development server on 1607 when needed and reuses an existing server locally. Ordinary UI assertions allow 15 seconds; full-catalog garden startup has a bounded 60-second readiness window because initial geometry upload and shader compilation can exceed the ordinary deadline. Pixel, error, contact and retention assertions still run after readiness. Traces from failed tests are saved under the ignored `test-results/` directory.

On a memory-constrained host, serialize GPU checks with `--workers=1` and run each browser file separately for each project. This gives each file a fresh browser while preserving every case and assertion. Collect a JSON report and exit status for every file; account for all tests rather than treating a passing rerun as a completed sweep. Include all development inspection suites and the separate readiness coverage with `DEV_INSPECTION=1` against the development server, with no species filter; use the discovered inspection matrix described below. Production and development checks both use port 1607.

For GPU lifecycle checks on Windows WebKit, a fresh browser process per case avoids carrying native graphics state between closed browser contexts. `npm run test:browser:isolated` derives the complete production matrix from Playwright's JSON listing and runs every case with one worker, normal tracing and the existing project options. It verifies that each selection executes exactly one case and retains per-case reports. `npm run test:browser:isolated -- --inspection` runs every development inspection case against a development server on 1607; `--list`, `--project=mobile` and `--grep=<expression>` support explicit inspection and diagnosis. Keep all assertion, pixel and error checks intact. Shared-process failures remain separate evidence and must not be described as fixed merely because isolated cases pass.

- `expanded-specimens.spec.ts`: new specimen routes, bloom and macro controls, and garden macro selection.
- `viewer.spec.ts`: garden macro selection, orbit drag, wheel zoom, and return without leaving the route.
- `experience.spec.ts`: home collection links, bloom/macro/lighting/pause controls, navigation, reduced motion, themes, legacy redirects, and the four-angle section.
- `scroll.spec.ts`: flower pixels and captions move together on the collection, specimen hero, and specimen angle gallery.
- `retention.spec.ts`: every catalog scene ID survives return scrolling; specimen angle scenes, scroll-study Canvas, and bloom controls retain their state.
- `mobile-performance.spec.ts`: constrained buffers and continuing frames across specimen, macro, collection, and garden.
- `gpu-residency.spec.ts`: native preview buffer allocation stays within visible geometry plus bounded renderer overhead; hiding every preview releases buffers while retaining all scene identities. The constrained absolute buffer ceiling remains enforced.
- `garden-activity.spec.ts`: hidden plants freeze their geometry updates, release native geometry buffers and material program references during selection and resume with the same geometry identities. Native allocation measurements must fall below half the full garden's buffer bytes and program count; CPU materials, uniforms and shared textures remain retained.
- `garden-preparation.spec.ts`: early selection while shader completion is pending, loading readiness, cancellation during real context loss and explicit retry. Controlled completion only delays the test's readiness signal; subsequent flower pixels come from the real renderer.
- `shader-reuse.spec.ts`: native shader reuse, atlas sampling, submitted geometry, actual compositor screenshots and a maximum of one pending constrained-garden GPU fence.
- `document-lifecycle.spec.ts`: discarded documents release renderer resources while browser history-cache retention stays intact.
- `lifecycle.spec.ts`: rapid scrolling/navigation without null event-target crashes; macro rendering with WebGPU unavailable.
- `rendering-fallback.spec.ts`: null/throwing capability probes across all public routes, actual renderer initialization failure after a successful probe, real context loss and retry with retained bloom state, and a thrown draw call. Recovery checks actual flower pixels as well as frames. Runs on desktop Chromium and mobile WebKit.

Renderer failures are contained at three boundaries: the shared capability probe, `SceneBoundary` around R3F, and the manually scheduled `RenderBudget` frame. All public canvases must remain behind `SafeCanvas`. Keep unsupported and pending capability states distinct. Retry is user initiated and must preserve DOM controls/selection; it creates fresh GPU resources instead of reusing a lost context. Do not suppress global errors or hide unrelated route errors.

Both npm and pnpm installs run `scripts/patch-fiber.mjs` to forward R3F 9.7.0's rejected async Canvas setup to its error state. It verifies and patches the ESM and both CJS bundles. On dependency upgrades, inspect the installed Canvas startup before updating/removing this compatibility fix, then run the renderer-rejection browser case. Installations using `--ignore-scripts` must run this script explicitly. `dist/` holds ignored research/test artifacts and is excluded from lint/type checking.

For manual loading inspection, disable browser cache and throttle JavaScript requests. Inspect the specimen overlay, collection code fallback, and garden overlay. The SVG should unfold and rotate while loading, then disappear when the scene draws. In all three themes, text and ornament must remain legible. With reduced motion enabled, verify a still flower, fixed light, no pollen, and a readable status. Do not add a fake delay solely to make the loader visible on fast connections.

Confirm that each route's `rel="icon"` link resolves to `app/icon.svg` and that its emblem matches the header. Next.js fingerprints this metadata asset; a browser may retain an older favicon until the page/tab refreshes.

## Visual and performance inspection

Use [the development inspection fixture](http://localhost:1607/dev/inspection/) for every affected species at front, side, 45 degrees, macro, bud, half bloom, and full bloom. Inspect petal edge thickness, folded normals, underside attachments, foliage, stamens, shadows, gaps, and intersections. The fixture is heavier than the public single-specimen page; use the public page for representative performance measurements.

The fixture's Detail control selects specimen detail or the distant garden overview tier. Overview changes still need visual review; inspect organ counts, paired structures, curved attachments and closed buds as well as their numerical geometry checks. Selecting a public garden flower restores its existing close-up detail.

Check a narrow viewport and actual touch interaction when available. Keep the main flower sharp in macro mode. Test pointer motion, cursor-light locking, tap/click pulses, reverse bloom, theme changes, and pause/reduced-motion behavior. No automated pixel or geometry test establishes botanical realism on its own.

Useful runtime diagnostics:

| Attribute / element                       | Meaning                                                       |
| ----------------------------------------- | ------------------------------------------------------------- |
| `canvas[data-surface-detail]`             | Tissue source: `vgpu` or the cached `webgl` CPU atlas.        |
| `canvas[data-lighting-backend]`           | HDR studio source: `vgpu` or the `webgl` CPU fallback.        |
| `.preview-stage[data-retained-scenes]`    | Number of lazily initialized scenes retained in this gallery. |
| `[data-flower-preview][data-scene-id]`    | Stable scene identity across offscreen pauses.                |
| `[data-flower-preview][data-render-rect]` | Preview scissor rectangle relative to its shared canvas.      |
| `canvas[data-render-budget]`              | Mobile or desktop rendering budget.                           |
| `canvas[data-render-frames]`              | Draw count sampled every 30 frames.                           |
| `#render-stats[data-fps]`                 | Sampled development hero frame rate, measured in wall time.   |

Wait for a fresh page to settle before comparing scene IDs; hot reloads during code edits can replace scenes. Offscreen retention lasts for the mounted route, not navigation away or a browser reload. The collection uses one WebGL context after every species is visited; a complete specimen page uses three after its angle gallery and scroll study initialize. The shared gallery backing buffer covers its finite grid but its DPR is bounded by pixel and dimension limits. Browser emulation does not establish performance on a physical phone. Use the Wind study toggle in the inspection fixture to check anchored bases and moving attachments.

Custom organ geometry is tested in `floral-surfaces.test.ts`; the [specimen dossier](architecture/expanded-forms.md) records research and interpretation. Run the seven-view fixture after changing shell sampling or folds.

`passionflower.test.ts` adds continuous palmate-leaf topology, corona pigment zones, finite folded normals, low-quality geometry bounds and fixed-support derivative checks. The [passionflower dossier](research/passionflower.md) describes its modular corolla, reproductive organs and climbing stem. Its canonical route and garden macro selection are included in `expanded-specimens.spec.ts`. Preserve optional organ interaction refs and the custom stem slot when extending these systems; no existing flower should acquire the vine's support constraint by default.

`passionflower.spec.ts` disables WebGPU to exercise the GLSL material fallback through bloom, macro and all themes. It rejects runtime/shader errors and samples actual canvas pixels. Driver informational warnings are not compile failures. `mobile-performance.spec.ts` also checks that entering macro keeps the mobile framebuffer size stable and the flower drawn; frame counters alone cannot establish visible rendering. Inspect a composited screenshot as well as pixel readback when checking WebKit behavior.

Spadix checks include capped topology, normal direction and mobile tessellation bounds. When validating retained galleries, check the framebuffer after registering all previews as well as after resizing: Canvas configuration can reset DPR even when its DOM size does not change. `RenderBudget` subscribes to renderer-store changes to reapply its limit.

`morning-glory.test.ts` verifies its periodic sealed shell, matched bud normals, thickness and nondegenerate unfolding triangles. `morning-glory.spec.ts` covers visible pixels, bloom, macro, themes, collection search and garden selection. Its [dossier](research/morning-glory.md) records the distinction between artistic reverse bloom and biological mature closure. `previewScale` is optional authored camera framing; it must not change geometry scale or existing species framing by default.

`fuchsia.test.ts` checks sealed parametric shells, intermediate triangles, valvate bud seams, two stamen lengths and pendant stability. `fuchsia.spec.ts` checks real rendering, reverse bloom, macro, themes, collection search and garden selection with WebGPU disabled. Its [dossier](research/fuchsia.md) documents source proportions and uncalibrated mechanics. Custom `Organs` now receive the optional `leaves` flag so upper-branch foliage honors the public API. Shared leaf shaders support an optional `veinColor`; absent values preserve the original appearance.

`specimen-geometry.test.ts` checks the five flexible specimens' sealed surfaces, positive thickness, deterministic normals, intermediate bloom triangles, organ arrangement and complete cage budgets including pinned obstacles. `petal-dynamics.test.ts`, `petal-deformation.test.ts` and `petal-lifecycle.test.ts` cover contact, pinned insertions, elastic recovery, extreme inputs, reverse bloom, frame-rate consistency, render bindings, shadows and retained time. `five-specimens.spec.ts` exercises actual flower pixels, themes, reverse bloom, search, both garden layouts, macro, keyboard pulse, pause, reduced motion and responsive cage budgets with WebGPU disabled. Cold software WebKit renderer/shader startup can exceed 15 seconds; the new readiness assertions allow 60 seconds without adding any product loading delay.

Run `npx tsx scripts/benchmark-petal-physics.ts` for warmed CPU-only measurements. Browser canvases expose `data-petal-physics`, `data-petal-nodes`, `data-petal-steps` and sampled `data-petal-ms`; macro must keep the same node count and advance the same step counter. Paused/offscreen counters freeze. CPU timing excludes draw and texture-upload cost. See the [validation record](validation/five-specimens-validation.md) for measured results and limitations.

## Maintenance

The global target inventory is [FLOWERS.md](FLOWERS.md); the interactive catalog is still `lib/flowers/catalog.ts`. After adding or renaming a specimen, run `npm run flowers:inventory` and `npm run flowers:check` so its mapping does not drift. These optional commands require Python 3.10+. Source metadata and checksums live in `data/taxonomy/source.json`; the generated audit manifest is `data/taxonomy/inventory.json`. Never relabel inventory entries as completed models just because a binomial matches.

The generator never downloads data. Before regenerating or checking, obtain the archive from the pinned publisher link in `data/taxonomy/source.json`, verify its bytes against the recorded checksums, and stage it under ignored `dist/taxonomy/`. Source-manifest and archive integrity pins require an explicit reviewed edition update. After staging the verified archive and exporting the current catalog, run `python scripts/flower_inventory.py --mapping-report` to check the tracked inventory and write `dist/taxonomy/wfo-mapping-candidates.json` for local review. This mode requires the archive already present and never rewrites the tracked outputs. It preserves accepted-name and synonym candidates, unresolved studies, same-target groups and conflicting targets without making an LC specimen identity assertion. The report and source archive stay out of Git. The WFO dataset terms do not grant rights to assets, captures, code or external references.

The existing catalog exporter reads source syntax instead of executing the V1 catalog. It accepts a literal `FLOWER_TYPES` array, the literal `FLOWERS` initializer and top-level literal `FLOWERS.push(...)` records before the established type-order sort. Reconcile declarations and records before changing a generated file. An unsupported mutation is source drift, not an omitted specimen.

From a Git checkout, run `node --import tsx scripts/export-flower-catalog.ts --authored-entrypoints` to derive ignored `dist/taxonomy/authored-entrypoints.json` without changing the regular catalog export. The optional locator view statically matches each authored slug to its exact named V1 dispatcher import and checks the Git-tracked source declares that export. It does not load the renderer, and its locators are not package subpaths, V2 modules, reviewed identities or downloadable assets. Run `node --test scripts/taxonomy/tests/catalog-source.test.mjs` for the exporter fixtures.

Keep these views separate. The **authored catalog** exposes the private metadata-only `packages/taxonomy/src/catalog.ts`, including exact authored slug selection and searchable authored labels. Regenerate checked-in metadata with `node --import tsx scripts/export-flower-catalog.ts --generate-authored-module` and use `--check-authored-module` to check bytes without replacing them. The module contains opaque V1 module locators, never an implementation loader. The private workspace fixture imports its emitted JavaScript and declarations via the sole internal package subpath, `@lc/taxonomy/preview/catalog`. This does not add a V1 dependency, a public SDK export, or a published package. Verify the local linkage and renderer-free boundary with `corepack pnpm@10.28.2 run v2:consumer` and `corepack pnpm@10.28.2 run v2:boundaries`.

For **target inventory**, `python scripts/flower_inventory.py --target-index` produces an ignored sorted membership artifact from the same verified WFO archive and canonical inventory. The neutral reader in `packages/taxonomy/src/catalog-views.ts` takes explicit bytes and separately pinned source/count/membership evidence rather than importing that artifact. The authored view can also use explicit reviewed LC identity bindings and the existing TAX-001 alias history; it never binds a WFO name candidate to a specimen on its own.

The **published artifact view** is empty in this checkout. A separate trusted approval must match the exact manifest bytes, rights and channel, the reviewed authored identity and source revision, and the artifact version/profile and bytes. The resolver checks those inputs; it does not publish a file or confer release rights. Test the neutral dependency closure with `node --test scripts/v2-boundaries/tests/taxonomy-metadata.test.mts`.

The WFO archive's sole missing parent is its nomenclatural Code record above kingdom Plantae. The importer permits only that pinned, source-verified boundary and requires it to attach solely to the expected Plantae kingdom. All other missing parents, duplicate IDs, missing accepted names, malformed rows and cycles fail before the document is written. `npm run test:taxonomy` exercises those boundaries. The importer preserves all accepted descendants of species, including uncommon infraspecific ranks, rather than silently dropping unfamiliar ranks.

Keep collection copy open-ended and aligned with the mission to create every flower. Use `FLOWERS` / `FLOWER_TYPES` for navigation bounds and test coverage. When adding a species, extend its type, catalog entry, palette, botanical construction, exhaustive dispatcher, and `FLOWER_STRUCTURES` registry and `WIND_PROFILES` response; verify all derived routes and previews. Add botanical sources and inspect the specimen before presenting it as available. The current implementation list does not define the project's final scope.

Keep `AGENTS.md` as the only agent instruction file. Its managed Next.js documentation block should remain intact; the installed Next generator recognizes the existing guide without requiring `CLAUDE.md`. Read framework docs under `node_modules/next/dist/docs/` before changing App Router conventions.

The SVG favicon duplicates the installed Lucide `Flower2` paths used by `Header.tsx`, with a slightly stronger stroke for small browser tabs. Keep both in sync if the emblem changes. The shared `BloomLoader` controls all decorative loading UI; `SceneReady` controls initial specimen/garden readiness. These are independent from procedural flower-opening animation and GPU material preparation.

Keep docs aligned with changed APIs and behavior. Use conventional commits for completed major changes, without coauthor trailers, and push under the established project workflow. Record actual checks and known limitations in the handoff.

`next-specimen-geometry.test.ts` and `next-specimen-dynamics.test.ts` add sex-specific Begonia, Cyclamen basal/reflexed anatomy, fertile lacecap and Protea floret checks, folded-tip containment, sealed dense prototypes, and transformed/pinned cage stress at both budgets. `floret-instances.test.ts` checks first-draw transforms, morph texture retention, full counts and folded Protea carriers. `snapdragon-pressure.test.ts` checks the same mouth pressure in cage rest and pinned insertions. `next-specimens.spec.ts` covers the new routes, rendered pixels, controls, gallery search and garden selection; `DEV_INSPECTION=1` enables the development-only `specimen-inspection.spec.ts` seven-view captures. Keep screenshots in ignored validation outputs.

Run `npx tsx scripts/benchmark-specimen-rendering.ts cyclamen,snapdragon,hardy-begonia,hydrangea,king-protea desktop,mobile` against a production server on 1607 for sequential warm frame samples. Fresh 30-frame boundaries avoid counting historical frames. Output includes renderer, buffer budget, tissue/HDR fallback, solver and CPU cage-texture preparation; GPU upload and drawing remain combined in frame wall time. `benchmark-petal-physics.ts` accepts the same optional comma-separated species filter. See [validation](validation/next-five-validation.md) for exact results and limits.
