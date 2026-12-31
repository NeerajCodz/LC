# CAP-001: permission-aware botanical reference capture protocol

**Status:** protocol and illustrative blank record only. This document does not report a captured specimen, calibrated measurement, scientific result, or permission to publish reference material. Use the [blank record](record-template.json) as a field checklist; its nulls, `unknown`s and `unavailable`s are deliberate, not omissions to fill with guesses. The pure [structural checker](../../tests/evidence/tickets/CAP-001/check.mjs) identifies incomplete/malformed records; it does **not** inspect source material, determine legal rights, validate calibration or approve release. QA-M1 supplies internal prerequisites, not a capture or distribution clearance.

## 1. Scope and rights gate (AC1)

Before access or any handling, identify the specimen owner/custodian, location and protected-species rules. Keep a separately reviewed permission decision and **opaque receipt ID** for each action below, with source, limitations, expiry and responsible reviewer in the non-public permission register. A repository license, citation, publicly visible image or permission for one action is not permission for another. `unknown`, `restricted` or `denied` is withheld. Do not place private permission documents, identity data, specimen coordinates, image bytes or access tokens in Git.

| Independent decision | Question before proceeding |
| --- | --- |
| Access | May the team enter and inspect this site/specimen? |
| Photography | May RAW photographs/video be taken, including flash/polarizers? |
| Measurement | May non-destructive scales, probes, color targets or instruments be used? |
| Collection | May tissue or the specimen be removed or dissected? Default **no**, especially if protected. |
| Retention | May original files, derived measurements and metadata be stored, where and for how long? |
| Attribution | What name, credit, citation and notice are required or prohibited? |
| Distribution | May any image, measurement, texture or derived reference set be redistributed, and in what scope? |

Record an opaque `receiptId`, `sourceId` and `limitations` for each decision. The record may say `cleared` only when a separately verified permission receipt supports that exact action; the checker cannot verify the receipt. If any action is unclear, do not perform it. If retention or distribution is unclear, quarantine the input from downstream packages, prompts, textures, reference boards and public evidence. Do not ingest reference photos into distributable albedo or textures. Third-party reference notes and LC-owned MIT code have separate rights. Artistic hero scenes never constitute approval evidence.

## 2. Specimen and acquisition dictionary (AC2)

Create one record per physical individual and visit, with a versioned non-public identity map where needed. `taxonId` is not proof of identification; identify the reviewer and uncertainty separately. For every field below, use an actual value with unit and source/receipt, or explicit `unknown`/`unavailable` and reason. Never invent calibration. A photographed ruler is not calibrated unless its plane, units and measurement method are recorded.

| Group | Required record fields and interpretation |
| --- | --- |
| Identity and condition | Taxon hypothesis, individual ID, age or `unknown`, stage, orientation, environment (temperature/humidity/wind when available), handling/movement and any damage. Distinguish individual observation from species-wide trait. |
| Scale | Scale bar/target ID, calibration ID, units, camera-to-target geometry, and **same depth plane** as the measured organ; record uncertainty and method. Off-plane or absent scale cannot support physical dimensions. |
| Camera | Device, lens, sensor, aperture/f-number, focal length, focus distance, pose/extrinsics, projection, exposure time, ISO, white balance and focus point. Preserve raw metadata rather than relying on a display screenshot. |
| Illumination/color | Light position, direction and intensity with units, polarization state/orientation, chart ID and chart calibration, environment/HDR ID or calibrated emitters, tone map and color pipeline. Separate light from material/albedo. |
| Raw and processing | Opaque RAW image IDs, SHA-256 of retained originals when permitted, derivative IDs, processing steps/versions and hash lineage; keep raw-linear and display-converted outputs separate. A metadata ID is not the file itself. |
| Macro | For small flowers, record rail step and calibration, focus-stack input frames/algorithm/version, alignment and rejected frames. A focus stack is reference evidence, not a single physical plane. |
| 3D/microscopy | Calibrated stereo or structured light when feasible; instrument and scale calibration. Tissue microscopy, destructive sampling or collection **only** with explicit permission for each action and welfare/protected-species review. Otherwise `not-applicable` or `unavailable` with reason. |

The [blank JSON](record-template.json) names these keys. An available field needs a traceable non-public source, not a placeholder; `sourceId`/`receiptId` are references, never proof by themselves. Keep original and processed files outside distributable packages until rights are verified.

## 3. Reproducible scene matrix (AC3)

Record every row, including an unavailable/not-applicable reason. `available` requires camera (device/lens/sensor/aperture/focal/focus/pose/projection), light position/intensity/units and polarization state, environment identity **and** an HDR SHA-256 or calibrated-emitter settings, exposure/ISO/white balance, color pipeline/tone map, scale target, raw-linear and display hashes, and processing lineage. Fixed animation also needs stage/timebase/frame sampling. A changed HDR, camera, white balance, timebase or renderer creates a different condition. `unknown` is not an HDR fallback, calibrated emitter setting, instrument, permission receipt, measurement reference or method; mark an unavailable condition with a concrete reason instead. Do not substitute a flattering angle or light for an unavailable cell.

| Scene ID | Required condition |
| --- | --- |
| `neutral-diffuse` | Neutral scale/color reference under diffuse illumination. |
| `front-directional` | Controlled front directional light. |
| `side-directional` | Controlled side directional light. |
| `grazing-raking` | Low-angle light revealing surface/edge texture. |
| `backlight` | Transmitted-light/tissue appearance without overexposure. |
| `outdoor-sun-sky` | Direct sun **plus** sky conditions, recorded separately from indoor emitters. |
| `overcast` | Diffuse outdoor/overcast conditions with environment record. |
| `low-key` | Low-key controlled scene, not a replacement for neutral approval. |
| `dry` and `wet` | Pair only if camera, light, environment/HDR or emitter settings, exposure, ISO, white balance, color pipeline, tone map, scale, stage and processing are matched. Record application of water and safety/handling; otherwise mark the pair **not comparable**. |
| `animation-fixed` | Fixed lighting/camera/color pipeline plus explicit timebase, sampled stages and behavior conditions. If motion not safely observable, `unavailable`. |

Preserve raw-linear renders or RAW-derived linear outputs and the display-conversion transform. Pin renderer/tool version, seed, profile, viewport, master/derivative hash and stage in a comparison record when software renders are later produced. Scene hashes are reference IDs; this protocol creates no scene. Lighting must stay external to distributable albedo. A hero/marketing render is a separate artistic product, not evidence of tissue, color or physical fidelity.

## 4. Board and contact-sheet definition (AC4)

The required board inventory is: whole plant front, side, 45°, back, overhead; flower macro and underside; reproductive organs macro; upper/lower leaf surfaces; stem attachments; bud, 25%, 50%, 75% and full bloom; representative wind and interaction states **where safely observable**. Include the rear surfaces, attachment points and occluded organ relationships, not only hero/top views. Each row carries `availability`, reason if unavailable/not applicable, scene ID, scale target, raw-linear hash, display hash, metadata ID and comparison-group ID. Time-lapse and interaction are conditional, not inferred from a still.

For tier-to-tier comparison, produce a contact sheet only from matched camera, light, environment/HDR or emitter settings, exposure, ISO, white balance, color pipeline, tone map, scale and processing-settings lineage. The validator compares those controls as one ordered tuple for any claimed matched dry/wet pair; output image hashes are different evidence, not matching controls. Record separate raw-linear and display-converted contact-sheet hashes and the settings/metadata record. A contact sheet cannot turn uncalibrated photos into calibrated measurements. An absent view stays absent with a reason; do not silently substitute a different organ, stage or angle. The blank [record](record-template.json) sets all 18 views unavailable because none were captured by this ticket.

## 5. Evidence grades, provenance and claim boundaries (AC5)

Every *individual parameter* claim has `parameter`, `value`, `provenance`, `evidenceGrade`, `applicability`, and evidence identifiers. A whole flower has no automatic grade. `value` uses a closed representation: qualitative text with no unit, or finite scalar/interval with a unit. An empty object, array-as-value, `NaN` or infinity is invalid. `unknown` and `optional` mean no asserted value; optionality is not permission or evidence. Applicability identifies illustrative/individual/organ/taxon/authored scope; an observed individual does not silently generalize to a taxon. Per-value uncertainty belongs to measured quantities.

| Grade | Permitted meaning; not a promotion to a higher grade |
| --- | --- |
| E0 | Illustration/anecdote/inspiration only. No scientific assertion or measured value. |
| E1 | Credible descriptions with source IDs; **qualitative** traits only. No physical number or measured color. |
| E2 | Licensed multiview images with documented scale/context and permission receipt; visible shape/variation cues. Uncalibrated photographs do not prove exact dimension or color. |
| E3 | Calibrated multiview/chart/physical measurement under recorded conditions, with individual+organ, protocol, settings, units, calibration and uncertainty. Only the measured domain is supported. |
| E4 | Instrumental microscopy/spectra/thickness/mechanics for a sampled individual+organ, with instrument, protocol/settings, units, repeatability and uncertainty; sampling/collection permissions still apply. |

Provenance is one of `measured`, `source-backed`, `inferred`, `authored`, `unknown` or `optional`. Inferred/authored parameters are not promoted by attractive renders or citation proximity. E1/E2 do not support numeric physical claims. For E3/E4, record **finite** numeric value and uncertainty with compatible unit; E4 also records instrument and repeated observations. The checker only enforces structure and grade consistency; it cannot determine whether a citation is credible, license applies, calibration is genuine or specimen identification is correct. Every claim is withheld pending independent review and separate rights verification.

## 6. Fidelity review vocabulary (AC6)

For each applicable axis, record target specimen/profile/scope and a **capability** level separately from the evidence grade. Applicable axes from [QA-001](https://github.com/NeerajCodz/LC/issues/143) are botanical identity/organ roles, morphology/landmarks, geometry/tissue integrity, optics/color, texture/detail, spatial structure, temporal stage, mechanics, environment, perceptual review and interoperability. `null` means **unreviewed**, not level 0. Mark non-applicable with a written reason in the review, not a fabricated score.

| Level | Review vocabulary (not a biological measurement) |
| --- | --- |
| 0 | Absent or broken for declared scope. |
| 1 | Present as a coarse authored placeholder. |
| 2 | Recognizable but major defects/gaps remain. |
| 3 | Constrained in-scope prototype with documented residual defects. |
| 4 | Independently reviewed controlled evidence within declared scope; not automatically measured biology. |
| 5 | Held-out/replicated validation for the declared specimen/profile/metric, with traceable evidence and limits. |

A critical botanical-identity/anatomy, mesh-integrity or optical failure blocks pass regardless of any average. A weighted score alone is never a release gate. No universal silhouette IoU, ΔE, polygon or FPS threshold is established here; calibrate metrics for a named specimen and comparison in QA-001. The legacy seven-view development fixture is useful regression coverage, not the sole or final realism review. An approval requires future owner/reviewer decision, rights review and exact held-out evidence, not this schema/checker.

## Verification boundary

Review [schema field coverage](../../tests/evidence/tickets/CAP-001/schema-field-coverage.json), [protocol checklist](../../tests/evidence/tickets/CAP-001/protocol-review.md) and [rights boundary](../../tests/evidence/tickets/CAP-001/rights-boundary-review.md) against AC1–6. Run `node --test tests/evidence/tickets/CAP-001/check.test.mjs` for structural/negative cases and `npm run docs:check` for local Markdown links. Neither command performs capture, verifies permission, inspects calibration, validates scientific truth or authorizes publication. CAP-002/003 must obtain their own evidence and rights decisions.
