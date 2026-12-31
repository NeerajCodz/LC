# Project LC · Living Colors

<img src="./assets/logo/lc-logo-ivory.svg" width="160" height="160" alt="">

**Our mission is to bring every single flower in the world to life in 3D.** Project LC is an ever-growing collection of interactive botanical specimens, built as a standalone Next.js application. The current catalog is a beginning; the mission grows beyond it. Every flower is built from curved, sealed 3D petal geometry; the collection contains no photographs, sprites, billboards, or imported flower models.

Explore the flowers currently available through the collection page. The source of truth for implemented specimens is `lib/flowers/catalog.ts`; new flowers join the collection as their geometry, materials, and behavior are developed and reviewed.

[FLOWERS.md](docs/FLOWERS.md) is the global implementation inventory, generated from the checksum-pinned World Flora Online June 2026 release. It lists accepted flowering-plant species and their accepted infraspecific taxa, including grasses, trees and inconspicuous flowers. Inventory entries are targets, not automatically generated models or claims of calibrated biological simulation. The current app catalog remains separate. Unresolved names, absent cultivars and unrecorded species remain explicit coverage gaps.

Project documentation: [documentation index](docs/README.md), [agent brief and implementation rules](AGENTS.md), [development and verification](docs/development.md), [botanical references](docs/botanical-references.md), and [wind/contact and mobile budgets](docs/architecture/wind-and-contact.md). `AGENTS.md` is the sole agent instruction file.

## Run locally

Requires Node.js 22.12 or newer. WebGL 2 enables the interactive 3D specimens when available; browsers without it retain the catalog, navigation, and botanical content without attempting to mount a renderer.

```bash
npm install
npm run dev
```

Open [localhost:1607](http://localhost:1607). Both development and production start scripts explicitly use port **1607**.

The repository uses pnpm for its checked-in lockfile. For a reproducible installation with that lockfile:

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

## Production

```bash
npm run build
npm start
```

Deploy as a regular Next.js application on a Node.js host or a Next.js-compatible platform. This repository has no dependency on ChatGPT Sites, hosted assets, API keys, or a database. Fonts are bundled locally.

## Pages and interaction

- `/` — the growing collection, with visible previews rendered directly inside their page frames. Compare front, side, 45-degree and macro views, and control bloom across the current catalog.
- `/flower/lotus/` (and each implemented species slug) — a dedicated cinematic specimen route with species metadata, catalog-driven selector, previous/next, bloom slider, replay, pause, lockable cursor lighting, macro camera, and scroll-driven growth. Legacy `/?flower=lotus` links permanently redirect here. Repeated slashes are normalized by Next.js.
- `/flower/lotus/#angles` — four simultaneous live views of the selected flower: front, 45°, side, and macro, with a shared bloom control. Every specimen has this gallery section.
- `/garden/` — naturally spaced flowers with anchored stems and gentle head contact. Every current catalog species appears on desktop and mobile, with a dedicated portrait planting layout. A shared bloom slider controls the garden. Click/tap a flower or use the accessible species selector for an in-place macro view; Return to garden or Escape restores the composition. Other plants stay mounted but hidden during macro viewing so they cannot obscure the selected bloom. The specimen link opens its dedicated page.
- `/gallery/` — an alternate route to the same growing collection shown at `/`.
- `/dev/inspection/` — development-only seven-view geometry fixture. It shows the not-found page in production. Select any species to inspect full bloom, multiple angles, macro, bud and half bloom side by side.

Drag the specimen or garden to orbit; use the wheel or a two-finger pinch to zoom. Camera presets transition smoothly and yield immediately to manual gestures. Click or tap for a bloom pulse and close-up. On specimen routes, the light follows the cursor by default; move it into place and use the light button to lock or release it. The equivalent macro, bloom, lighting and pause actions are available through keyboard-accessible DOM controls. Escape closes the collection selector. Reduced-motion preferences disable pulses, pollen and cursor-light movement, simplify camera movement and make bloom controls immediate.

The original Lucide `Flower2` emblem sits beside **LC** in the header and appears in the SVG favicon, on a forest-charcoal tile with ivory strokes. Next.js discovers `app/icon.svg` and adds its metadata on every route. One rounded toggle cycles through **Current** (forest charcoal), **Black**, and **White** (warm ivory). Its sliding thumb and leaf/moon/sun icons show the active theme; its accessible label names the current and next theme. Themes update both the interface and the 3D background/fog. The choice persists in local storage for the current origin and synchronizes between browser tabs; flower pigments stay consistent across themes. The footer carries the full **living colors** wordmark.

### Loading

`BloomLoader` draws a small SVG flower with staggered petal unfolding, a slowly rotating flower head, opening leaves, a traced stem, and restrained pollen. It uses theme colors and CSS animation, so it can appear before the 3D code loads. A single polite status message announces loading; the decorative SVG is hidden from assistive technology. Reduced-motion preferences show a still, open flower with no rotation or pollen.

The shared loader covers route Suspense, collection/inspection code loading, and initial specimen/garden preparation. `SceneReady` removes the specimen and garden overlays after their first drawn frame, without an artificial minimum wait. vgpu bakes continue asynchronously with working material and lighting fallbacks. Scrolling back to an already visited preview resumes its retained scene without replaying loading. The SVG ornament is UI only; every specimen remains real 3D geometry.

The collection also includes [Great White Trillium](docs/research/trillium.md), [Devil’s Trumpet](docs/research/datura.md), [Giant Allium](docs/research/allium.md), [Rosemary Grevillea](docs/research/grevillea.md) and [Yellow Slipperwort](docs/research/calceolaria.md). Each uses dedicated floral and leaf geometry with the same typed API, anchored motion and optional detailed contact. Their research dossiers distinguish authored display choices from source-backed anatomy.

## Flower API

Use inside a React Three Fiber canvas:

```tsx
import { Flower } from "@/components/flowers/Flower";

<Flower
  type="rose"
  color="#b31e47"
  bloom={1}
  growth={1}
  scale={1}
  position={[0, 0.5, 0]}
  rotation={[0, 0, 0]}
  animationSpeed={1}
  windStrength={0.8}
  cursorStrength={1}
  interactive
  stem
  leaves
  quality="high"
/>;
```

Set `rooted` to interpret `position` as the fixed planting point; otherwise it remains the head origin for compatibility with previews.

`bloom` and `growth` are normalized to 0–1 by the UI. Bloom is clamped inside the animation hook. `growth` is optional and defaults to 1; it allows the scroll sequence to animate the rooted stem separately from the petals. `hovered`, `paused`, `reducedMotion`, `pulse`, `onHover`, and `onClick` support embedding and interaction. Increment `pulse` to trigger a secondary bloom. Set `animateEntrance={false}` for immediately composed gallery previews while preserving subsequent bloom animation. Omit `color` to use the authored species pigment palette; a custom color generates a coordinated root-to-tip palette. Specialized organs such as sepals, seeds and the orchid lip retain their botanical colors.

`physics="ambient"` is the default. The flexible specimens documented in the research dossiers below support `physics="detailed"`: pinned surface cages resolve thickness-aware vertex/triangle and edge contact, then transfer displacement and normal changes to sealed meshes and their shadows through a WebGL 2 texture. The focused viewer and selected garden flower enable it; retained previews and the full garden stay ambient. Macro tessellation changes retain the cage. Device-budget changes rebuild a smaller cage at the current bloom; reduced motion settles immediately and inactive/paused time never accumulates a catch-up step. Incrementing `pulse` also drives Sweet Pea's elastic wing/keel depression and Snapdragon's lower-palate depression. A keyboard-accessible pulse button is available on these specimen pages.

Additional slugs are `cyclamen`, `snapdragon`, `hardy-begonia`, `hydrangea` and `king-protea`. Cyclamen has individually curved basal stalks and silver-zoned leaves; Begonia preserves male/female floral differences and continuous asymmetric leaves. Hydrangea's fertile flowers and Protea's true florets use real sealed, instanced organ geometry with matched folded normals and shadows. Quality changes reduce tessellation while retaining every authored floret. Dense centers follow bloom and anchored carriers; they do not each receive a contact cage.

Research dossiers: [Cyclamen](docs/research/cyclamen.md), [Snapdragon](docs/research/snapdragon.md), [Hardy Begonia](docs/research/hardy-begonia.md), [Lacecap Hydrangea](docs/research/hydrangea.md), and [King Protea](docs/research/king-protea.md). Their [validation record](docs/validation/next-five-validation.md) separates geometry/mechanics checks, visual review, browser emulation and measured costs.

Research dossiers: [Carnation](docs/research/carnation.md), [Plumeria](docs/research/plumeria.md), [Foxglove](docs/research/foxglove.md), [Sweet Pea](docs/research/sweet-pea.md), and [Bougainvillea](docs/research/bougainvillea.md). Their counts, dimensions, pigments and mechanical constants are authored studies, separately documented from source-backed anatomical traits. See [validation and measured costs](docs/validation/five-specimens-validation.md).

Recent additions expose `hellebore`, `primrose`, `petunia`, `lily-of-the-valley`, `snowdrop`, `gladiolus`, `delphinium`, `alstroemeria`, `gerbera`, and `zinnia`. They preserve distinct nectar cups, fused corollas, unequal tepal whorls, spurs, resupinate or divided leaves, and true ray/disk florets. Gerbera's central flowers are bilateral; Zinnia's are five-lobed. Dense flowers retain all authored instances at constrained quality while their main rays/shells use bounded contact cages.

Their [research dossiers](docs/botanical-references.md) distinguish anatomical evidence from authored counts, dimensions, pigments and mechanical parameters. The [validation record](docs/validation/ten-specimens-validation.md) records geometry/contact checks, botanical view review, browser coverage and measured costs, including taxonomy and physical-device gaps. Collection pages continue to show up to 15 flowers each.

The next batch adds `ranunculus`, `anemone`, `crocus`, `freesia`, `lisianthus`, `camellia`, `magnolia`, `gardenia`, `nasturtium` and `cosmos`. Dedicated anatomy distinguishes double petal cups, petaloid sepals, striped basal foliage, bent spikes, fused floral bases, woody shoots, spiral reproductive organs, hollow nectar spurs, peltate leaves and true disk florets. All use anchored motion and focused contact physics; dense organs preserve their full authored counts at constrained quality. The [research dossiers](docs/botanical-references.md), [implementation plan](docs/plans/next-ten-realistic-specimens.md) and [validation record](docs/validation/next-ten-specimens-validation.md) separate anatomical evidence, authored parameters and measured checks.

Additional slugs are `pansy`, `african-violet`, `bluebell`, `hyacinth`, `amaryllis`, `canna`, `agapanthus`, `wisteria`, `bottlebrush` and `scabiosa`. Their dedicated geometry preserves bilateral spurred corollas, joined anthers, one-sided bells, waxy racemes, unequal trumpets, petaloid half-stamens, converging umbel stalks, paired keels, fine red filaments and distinct marginal/inner florets. Authored counts and pigments remain separate from source-backed traits in the [research dossiers](docs/botanical-references.md). Fine instanced organs follow their anchored floral carriers; they do not each receive an independent contact cage. Accessible pulses apply throughout a specimen, including the lower flowers of a hanging raceme.

Their [validation record](docs/validation/floral-forms-validation.md) distinguishes botanical evidence, authored parameters, real mesh attachment checks, browser review and measured costs.

The collection also includes `lupine`, `hollyhock`, `fritillaria`, `tuberose`, `ixora`, `pentas`, `torenia`, `lobelia`, `hoya` and `impatiens`. Dedicated structures preserve papilionoid whorls, an epicalyx and staminal column, hanging six-tepal bells, paired tubular flowers, four- and five-lobed cymes, bilateral lips, a natural dorsal cleft, waxy coronas and continuous hollow sepal spurs. Each has its own foliage, pigments, tissue response, bloom stages and anchored motion. The [research dossiers](docs/botanical-references.md) distinguish botanical evidence from authored counts, dimensions and mechanics. Tuberose follows the pinned WFO concept `Agave amica`; its dossier records the different current POWO treatment.

Torenia's detailed interactive view responds only to a visible inner stigma face. The touched lobe closes independently and stays closed. The optional `pulseSerial` prop is an explicit authored reset counter; increment it separately from the general `pulse` animation counter. The accessible Pulse control advances both, while ordinary flower clicks retain closure. This reset does not represent measured natural reopening. Leaf blades follow rooted stem motion; they do not each have a separate contact cage.

The [Wishbone Flower repair record](docs/validation/torenia-repair-validation.md) documents its researched bilateral corolla, closed-organ containment, calyx clearance, pigment seam and fresh validation.

Their [validation record](docs/validation/cymes-and-spikes-validation.md) records geometry, contact, visual and browser checks, measured costs and remaining botanical and device limits. Raw [CPU measurements](docs/validation/data/cymes-and-spikes-cpu-measurements.json), [focused rendering observations](docs/validation/data/cymes-and-spikes-rendering-measurements.json) and [constrained garden observations](docs/validation/data/cymes-and-spikes-garden-measurements.json) preserve their measurement scope and source provenance.

## Architecture

The collection also includes researched Gazania, Scarlet Sage, Flowering Tobacco,
Lantana and Purple Coneflower studies, with separate true florets, fused corollas,
foliage and bounded contact cages. Their [validation record](docs/validation/five-floral-forms-validation.md)
links the anatomy, geometry/browser checks and measured limits. They extend the
ongoing collection rather than defining its final scope.

The tissue atlas receives a cached CPU-generated field at the device budget before the first tissue material compiles. Its deterministic samples match the optional GPU bake; devices without WebGPU sample the same shared texture rather than evaluating the full noise field for every fragment. A successful GPU bake upgrades that texture in place. The procedural shader remains a preparation-failure safety net.

Internal `SpecimenSurface.tissue` channels distinguish inner segments, guides, disk tissue and leaves without extending the public Flower props. Dedicated leaf geometry initializes morph targets and supplies neutral vertex colors to the tissue shader; leaf pigments remain independent of petal root gradients.

Internal `SpecimenSurface.minimumColumns` and `minimumRows` optionally preserve anatomical silhouette features across all quality tiers. These sampling floors apply after the quality or overview grid is chosen; surfaces without them retain their existing grid. They affect rendered shells and their attachment sampling, not the separate contact-cage resolution. Torenia uses them to preserve rounded lips, calyx wings and leaf teeth.

Compatible tissue and calyx materials share shader programs while species, marked regions, scattering and pigments remain independent uniforms. Dedicated blades share programs by venation, with separate underside and vein colors per material. Geometry, organ arrangements and authored optical responses remain species-specific.

The full garden uses `quality="overview"` for distant unselected plants while retaining every authored plant, petal, floret and reproductive organ. This tier reduces mesh tessellation and tiny repeated prototypes, preserving sealed thickness and bloom normals. Selecting a flower restores medium detail on constrained devices or high detail on desktop and enables detailed physics. Focused macro views and retained previews keep their existing detail levels.

Compatible overview shells share meshes, with independent per-shell bloom delays, closed positions/normals and pressure deformation in the tissue and shadow passes. Garden close-up pauses hidden plants, removes their contact bodies and releases their native geometry buffers and material program references while retaining CPU geometry, morph targets, materials, uniforms, atlas textures, scenes and animation refs. Returning to the garden reuploads geometry, recompiles needed programs and resumes those same plants. Renderers release their GPU resources when a document is discarded; browser history-cache documents retain them.

Constrained gardens use a WebGL 2 fence to keep at most one unfinished GPU frame submitted. The clock polls completion without blocking and advances animation only when it can draw; context loss, document disposal and unmount clean up the fence. This bounds queued work without promising a particular frame rate.

Before desktop and constrained gardens draw their flowers, they prepare visible material programs inside the renderer's actual color pass. The guarded clock polls Three's parallel-compilation readiness and cancels that work on loss or unmount. The original scene supplies lights and environment; objects keep their parents, morphs and materials. The loading ornament remains until flower frames can draw. Devices without parallel compilation use Three's normal readiness fallback.

Retained previews upload geometry only while their actual bounds intersect the viewport, then release native geometry buffers while preserving their CPU geometry, folded attributes and scene identities.

```text
app/                         App Router pages, route loading, errors, and icon.svg
components/
  Experience.tsx             Specimen UI and closing/entry transitions
  Gallery.tsx                Collection layout and visible previews
  AngleGallery.tsx           Four simultaneous views of the selected species
  Garden.tsx                 Garden controls
  ui/                        LC header, theme toggle, and SVG BloomLoader
  flowers/
    Flower.tsx               Exhaustive species dispatcher
    BotanicalView.tsx        Reusable camera, lighting, and preview content
    FlowerPreview.tsx        DOM preview registration; stable scene identity
    FlowerPlant.tsx          Reusable plant hierarchy and interaction
    FloralParts.tsx          Thick organ shells and individually posed tepals
    PetalWhorl.tsx           Instanced petals with individual transforms/morphs
    FlowerCore.tsx           Phyllotaxis seeds, florets, pods and stamens
    Stem.tsx, Branch.tsx      Tapered stem, leaves, veins and branches
    <species>/               Distinct botanical construction per species
  scene/                     Lights, studio environment, camera, pollen, effects
    PreviewStage.tsx         Shared in-flow WebGL renderer and retained scene portals
    SceneReady.tsx           First-frame readiness for scene loading overlays
    RenderBudget.tsx         Bounded buffers and visibility-aware frame scheduling
    GardenDynamics.tsx      Shared wind and compliant head contacts
hooks/                       Bloom damping, pointer projection, quality, interaction
lib/
  flowers/                   Typed public API, metadata and whorl construction
  three/                     Parametric geometry, physical materials, seeded noise
  gpu/                       vgpu tissue/HDR bakes, WGSL, and CPU reference field
docs/                        Development guide and botanical source notes
tests/                       Geometry, events, GPU pixels, and browser scenarios
```

### Geometry and animation

Petals have indexed front and back surfaces joined around their perimeter. Thickness is applied along their computed surface normals, including recurved tips. Open and folded positions **and normals** are generated once, with deterministic seeds. Each instanced petal receives its own morph weight, opening delay, rotation, size, twist and tone. The Tulip uses cylindrical cup sections; the general petal generator supports rounded, tapered, ruffled, notched and spotted profiles.

Species vary in whorl structure, petal count, profile, opening angle, core organs and branching. The Rose uses nested spiral whorls; Dahlia and Chrysanthemum use hundreds of different-sized florets; Sunflower uses 610 phyllotaxis seeds; Jasmine and Cherry Blossom form branch groups; Lavender uses tiered florets on multiple spikes. The Lotus has a dedicated tapered receptacle, recessed carpel sockets, 156 curved stamens, and a peltate leaf on its own petiole. Lily and Tulip have six filaments with paired anthers and separate pistils; Hibiscus has a curved column with five stigma tips. Species-specific foliage includes compound leaflets, actual toothed/lobed margins, and basal strap leaves. These are artist-directed procedural specimens, not scans of individual plants. See [botanical references and interpretation notes](docs/botanical-references.md).

Stem vertices and leaf/head attachments follow the same clamped bend, with zero displacement and slope at the planting point. Species-specific damped springs and delayed petal flutter keep the hierarchy from moving rigidly. Garden planting reserves mature head envelopes; lightweight contact constraints separate heads and let nearby petals yield. These authored responses approximate plant mechanics, not full cloth collision. See [wind and contact](docs/architecture/wind-and-contact.md). Pointer rays intersect a world-space plane; local proximity drives individual petal response. Camera motion is damped; flower switching closes the outgoing petals before mounting and opening the next specimen. No global state store is needed.

The [expanded floral forms dossier](docs/architecture/expanded-forms.md) covers Poppy, Daffodil, Iris, Calla Lily, Anthurium, Columbine, Bleeding Heart, and Bird of Paradise. These introduce hollow coronas, wrapped spathes, nectar spurs, inflated pouches, and independently posed floral organs. `FlowerPlant` accepts an internal typed `Organs` component for structures beyond radial whorls. Custom surfaces retain physical thickness and matched folded normals. Garden framing grows with planted envelopes.

[Blue Passionflower](docs/research/passionflower.md) adds separately colored sepal shells, a four-series filament corona, raised anthers and styles, gland-bearing petioles and continuous palmate leaves. The internal `StemComponent` slot supports its climbing shoot and coiled tendrils. `supportHeight` moves the fixed bending boundary to the vine attachment; the free peduncle and head share that deformation. Other species retain their rooted cantilever behavior. Specialized organs can consume the existing pulse and cursor refs without React updates inside animation frames.

Mobile keeps a stable DPR request of 1 through macro transitions, with lower ratios when the shared pixel budget requires them. Macro increases mesh detail without reallocating a larger framebuffer. This avoids the blank composited macro view reproduced in mobile WebKit at fractional upscaling and keeps mobile fill cost at its normal-view level; MSAA remains enabled.

[Morning Glory](docs/research/morning-glory.md) introduces a periodic fused corolla shell with a twisted bud, pale included stamens, five midpetaline pigment bands and a supported twining shoot. Its cordate leaves and sepals carry quality-scaled geometric pubescence. `previewScale` gives tall, forward-projecting specimens sufficient camera distance without changing their anatomy. Shared leaf profiles only generate trichomes when explicitly authored.

[Hardy Fuchsia](docs/research/fuchsia.md) adds a woody, opposite-leaved shoot with pendant red-and-purple flowers: a cylindrical hypanthium, valvate sepals, overlapping petals, unequal stamen series and a four-lobed stigma. Separate gravity-restored pedicel responses follow the branch wind. The reusable parametric shell supports sealed rectangular and periodic surfaces with folded normals; optional leaf vein pigments preserve existing profiles.

### Materials and lighting

Physical petal materials use species-specific root, body, edge, and vein pigment zones in `lib/flowers/palettes.ts`. Shader uniforms are converted to linear color space by Three.js. Subtle mottling, darker inner layers, neutral vertex shading, restrained tinted sheen, and a balanced studio light preserve saturated pigments and clean ivory whites. Procedural veins, derivative-based micro-normal detail, roughness variation and restrained back scattering add surface detail. This is a real-time approximation of organic light transport, not volumetric subsurface scattering. A procedural HDR studio environment provides reflections without an external image download. Desktop effects include ambient occlusion, multisample antialiasing, and a subtle vignette. Depth-of-field and visual bloom are disabled so zooming preserves sharp petal and pollen detail. Procedural tissue noise is filtered at a distance to reduce shimmer.

### WebGL and vgpu

All flower geometry, morphs, PBR lighting, shadows, instancing, and interaction render through Three.js / React Three Fiber in **WebGL 2** when the browser can create a context. Hardware acceleration is not required: software WebGL 2 remains valid, and unavailable or lost contexts fall back to non-interactive DOM content instead of failing the route. [vgpu](https://vgpu.sh/docs/get-started/web) is a WebGPU library; its `Surface` requires a WebGPU canvas context and cannot replace an existing WebGL canvas directly.

`SafeCanvas` isolates scene errors, and `RenderBudget` catches draw-loop exceptions outside React. A shared, hydration-safe capability store performs one probe per attempt. On failure, rendering stops across the mounted page while search, flower navigation, themes and botanical text remain usable. Unavailable 3D controls are disabled. **Try 3D again** explicitly retries without reloading or resetting DOM bloom/selection state; there is no automatic retry loop. Checking support does not briefly announce an error. This handles recoverable JavaScript/context failures; it cannot prevent a browser or operating-system process from being terminated.

The installed R3F 9.7.0 Canvas leaves its asynchronous configuration rejection unhandled. `scripts/patch-fiber.mjs`, run by `postinstall` with npm or pnpm, forwards that rejection to Canvas's existing error state so `SceneBoundary` can contain it. The patch is idempotent, checks the exact version and bundle text, and fails explicitly if an upgrade needs review. If installation scripts are disabled, run `node scripts/patch-fiber.mjs` before building. This complements [R3F's error-boundary guidance](https://r3f.docs.pmnd.rs/api/canvas) and the browser's [context-loss event](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/webglcontextlost_event).

On WebGPU-capable browsers, `SurfaceDetail` asynchronously starts a real vgpu render pass that generates a **linear tissue atlas (1024² desktop, 512² mobile)**. Its three channels encode vein irregularity, pigment mottling, and cellular roughness/micro-height. The atlas is read back once, mipmapped, and shared by all species' WebGL materials. This avoids repeatedly evaluating those noise fields per fragment. The temporary WebGPU device and resources are disposed after the bake; there is no per-frame GPU readback or additional onscreen canvas. This is procedural material data, not a flower photograph or sprite.

If WebGPU is missing, blocked, or initialization fails, the cached CPU atlas remains active, with the complete GLSL field available before atlas preparation. WebGPU preparation never suspends a flower canvas. `canvas[data-surface-detail]` reports `vgpu` or `webgl` for development inspection. Preview pointer events fall back to the renderer-owned canvas when Suspense clears the wrapper ref, preserving event cleanup during fast scrolling and route changes.

Lighting also uses vgpu: `studio-lighting.wgsl` renders a **RGBA16F HDR environment (1024 × 512 desktop, 256 × 128 mobile)** containing warm key, cool fill, and rim emitters. WebGL's [PMREMGenerator](https://threejs.org/docs/pages/PMREMGenerator.html) prefilters that radiance for the actual material roughness, lighting curved petals, leaves, and anthers with diffuse irradiance and soft reflections. Direct WebGL lights still supply moving highlights and shadows. One non-shadow-casting spotlight follows the cursor in screen space; reduced motion and pause freeze it. The vgpu environment remains static, avoiding rebakes and GPU readbacks during pointer movement. The HDR bake is shared application-wide; the filtered environment is cached once per WebGL renderer with reference-counted cleanup. No lighting render pass or readback runs every frame. WebGL-only devices use the same analytic studio field, generated at 512 × 256 on desktop and 256 × 128 on mobile. Tissue and studio jobs are serialized to avoid simultaneous temporary GPU allocations. `canvas[data-lighting-backend]` identifies the source. The GPU pixel test compares the complete HDR field against the fallback and verifies that highlights exceed 1 without clipping.

### Performance

Petals are instanced per whorl; dense reproductive organs use instancing or merged geometry, and pollen is batched. Geometry/material construction is memoized and resources are disposed on replacement. Vector, matrix and color scratch objects are reused in frame callbacks. Desktop hero geometry is high, upgrading to ultra in macro mode. Constrained devices start with low geometry and use medium in single-specimen macro mode; previews remain low. Touch interaction uses a simple hit envelope rather than raycasting every petal. Mobile skips expensive shadows/postprocessing and reduces pollen.

`RenderBudget` limits constrained devices to 30 FPS, 1.5 million backing pixels and 4096 pixels per dimension, subject to GPU limits. Desktop allows 6 million pixels and 8192 per dimension, with requested DPR 2 (2.5 for macro). These bounds include tall gallery canvases; they do not represent total VRAM consumption. Hidden pages and inactive scenes stop advancing, and simulation deltas are bounded on resume.

Each gallery uses **one WebGL context** and a separate retained scene per visited preview. Intersection visibility initializes each scene once, then pauses/resumes it. `useActiveFrame` skips offscreen bloom, wind, petal matrices and interaction updates while retaining their refs, CPU geometries, materials and scenes. Offscreen previews release native geometry buffers for re-upload when visible again. Unvisited scenes remain lazy; leaving the route releases them. A specimen route's scroll study also stays mounted after its first visit, with its render loop paused offscreen. The collection uses one context after visiting the entire current catalog; a complete specimen page uses three (hero, angle gallery, scroll study).

The shared gallery canvas is positioned inside the document-flow grid. Scissor rectangles are computed from the canvas and preview bounds sampled together, so native scrolling moves the flower pixels and captions together. This avoids both fixed-overlay scroll drift and one-renderer-per-flower context limits. The canvas backing buffer covers the finite gallery grid; only nearby scene rectangles are drawn. The implementation follows [R3F's guidance on avoiding repeated mounts](https://r3f.docs.pmnd.rs/advanced/pitfalls).

Frame rate depends on the browser, GPU, display resolution, active effects and selected species. The development hero exposes a screen-reader-hidden `#render-stats` output with a sampled `data-fps` value for local profiling. The seven-view inspection fixture is intentionally heavier than the public specimen view.

## Validation

The optional taxonomy tooling requires Python 3.10+ in addition to the normal Node.js setup. [Stage the exact pinned CC0 source](docs/development.md#maintenance) in ignored `dist/taxonomy/` first; the generator never downloads it. `npm run flowers:inventory` verifies the known source and archive checksums and generates the searchable `docs/FLOWERS.md` plus provenance metadata. `npm run flowers:check` audits reproducibility against the current catalog; `npm run test:taxonomy` checks classification boundaries and failure handling. The large inventory is not imported into the site or browser bundle.

```bash
npm run typecheck
npm run lint
npm test
npm run check:shaders
npm run test:gpu
```

Wind tests cover fixed roots, spring recovery, head contact, and mature garden clearance. Performance tests cover backing-buffer limits and bake queue recovery. The mobile browser regression visits specimen, macro, collection, and garden, checking bounded buffers and live frames. Physical-device performance still needs measurement.

Geometry tests cover every species and every petal layer: closed topology, positive thickness, finite morph positions/normals, deterministic seeds, bloom endpoints, spring stability and characteristic organ counts. Lotus checks additionally cover sealed organ surfaces, outward normals, recessed sockets, and stable stamen variation.

The event regression exercises null refs, reconnection, and listener cleanup using the actual R3F event manager. GPU checks require a working WebGPU adapter: `npx vgpu doctor --pretty` diagnoses it. `check:shaders` validates both WGSL programs on a real device. `test:gpu` checks deterministic tissue atlas readback against a numerical reference and verifies the HDR studio field against its CPU fallback, including unclipped radiance above 1.

Optional Playwright scenarios are included for desktop and mobile regression checks:

```bash
npx playwright install chromium webkit
npm run test:browser
```

Browser scenarios also check that flower canvases and captions move by the same amount when scrolling down and back up on the collection, specimen hero, and specimen angle gallery.

Lifecycle scenarios cover rapid preview teardown, gallery/specimen navigation, and macro viewing with WebGPU unavailable. To use an installed Google Chrome for desktop tests, set `PLAYWRIGHT_CHANNEL=chrome` in your shell. The default uses Playwright's bundled Chromium; the mobile project uses WebKit.

Retention scenarios visit every implemented species, scroll back, and assert unchanged scene identities with exactly one collection canvas. Coverage and navigation derive from the catalog rather than a fixed collection size. The specimen test verifies that its angle scenes, scroll-study canvas, and bloom control survive scrolling away and returning.

Use `/dev/inspection/` for the visual checks that numerical tests cannot establish. Confirm silhouettes, overlap, underside attachment and macro detail, then verify pointer/touch motion and the garden on the target GPU. See the [development guide](docs/development.md) for loading, favicon, fallback, and scroll verification details.

## Toolchain compatibility

Next.js 16.3.4 and React 19.2.8 were the stable releases at implementation. Type checking uses TypeScript 7.0.2. ESLint and Next.js build tooling use Microsoft's TypeScript 6 compatibility alias because TypeScript 7.0 does not expose the older compiler API. This follows Microsoft's [side-by-side configuration](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6.0). Three.js 0.185 is pinned to the supported peer range of the installed postprocessing version.
