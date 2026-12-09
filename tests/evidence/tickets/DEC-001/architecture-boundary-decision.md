# DEC-001: Where the botanical library ends and its consumers begin

**PROPOSED • Decision owner: NeerajCodz • Owner decision date: pending.** This is review material for #56, not an approved ADR. QA-M0 (#147) must first deliver its frozen outputs, rights boundary and known failures. No parity, rights clearance, migration, publication or implementation gate is certified here.

## Existing baseline versus destination

At the [frozen README](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/README.md), the application is the deliverable: it presents interactive flowers using WebGL 2 with a browser fallback. [Development notes](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/docs/development.md) describe how to exercise it; the [package manifest](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/package.json) and [lockfile](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/pnpm-lock.yaml) describe the runnable stack, not portable SDK contracts. [Botanical references](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/docs/botanical-references.md) distinguish observed traits from authored interpretations; preserve that distinction in the species definitions.

## Proposed ownership and dependencies

The product is the botanical library. Neither the website, a Blender add-on nor a JavaScript rendering engine defines its data model. Dependency arrows mean “may import”: **applications → adapters → engine → core**. Consumers need not import every intermediate layer to read plain botanical data.

| Boundary | Owns | Does not own |
| --- | --- | --- |
| Taxonomy / species | Scientific identity, stable identifiers, specimen reference evidence and authored variants | Renderer objects or route paths |
| Core / IR | Neutral organ graph, units, frames, semantics and portable contracts; must load in a Node-only process | React, Next.js, DOM, Three.js classes, WebGPU or Blender dependencies |
| Geometry, materials, motion and physics | Organ surfaces, tissue descriptions, lifecycle and deformation in neutral representations | Browser-specific mesh, shader or hook objects |
| Engine | Assembly and evaluation of species using those contracts | UI, browser state and DCC authoring operations |
| Blender / Cycles production | Editable masters and offline reference rendering, preserving correspondence to neutral organ IDs | Reinterpreting biological identity in an exporter |
| Exporters and runtime adapters | Conversion into format-specific assets; Three.js is the principal interactive browser adapter | Deciding core semantics from lossy export data |
| Registry / CLI | Discovery, versioning, integrity, retrieval and command-line access | Implicit publication or silently changing the package scope |
| Web / React | Presentation, interaction, accessible fallback and compatible routes; consumes the library | Canonical species definitions |

## Production and migration rules

Use neutral semantics as the source of truth. Build the editable Blender master and compare Cycles reference views with attributed specimen evidence. Only derive performance tiers after master acceptance. For each derivative declare which organs, silhouette and behavior must survive, what geometry or shading may simplify, and the target device, frame and memory budgets. Compare against the master at declared views and scales and measure runtime on its target. Budgets are elastic across tiers; real three-dimensional anatomy is a floor, not a billboard optimization. Neither a browser budget nor a cheaper production tool downgrades the master.

Keep the frozen V1 tree executable as the comparator. Compare stable routes, valid anatomy/identity, interactions, behavior and accessibility, including fallback paths, specimen by specimen. Keep compatibility paths alongside replacements until capability-specific comparisons pass with evidence, known failures distinguished and rights checked. Re-engineer limiting internals; V1 technical debt is not a parity obligation. An intentional redesign requires explicit authorization documenting the changed behavior. Without evidence, retain the path and mark the capability unverified.

## ADR ownership and review crosswalk

NeerajCodz owns the following decisions; this draft records their proposed scopes, not approval. CORE-001 specifies neutral semantics; CORE-003 enforces dependencies, workspace ownership and exports.

| ADR | Proposed responsibility | Reject |
| --- | --- | --- |
| ADR-001 | Library is the product; the site is one consumer. | A core type containing a Three.js mesh or React component. |
| ADR-002 | Realism of the editable master precedes derivative optimization. | Decimating the master to meet a phone budget before recording a reference. |
| ADR-009 | Keep real 3D organs and the anatomical floor at every fidelity tier. | A flat texture standing in for required floral organs. |
| ADR-013 | Price is not a selection criterion; select against quality and technical evidence. | Replacing a validated tool solely because the alternative is cheaper. |
| ADR-014 | Retain routes, identity, accessibility and behavior unless redesign is authorized. | Dropping keyboard interaction or a legacy specimen URL because the replacement looks equivalent. |

| Criterion | Reviewer check |
| --- | --- |
| AC1 / R1 | Trace the import direction and ownership table; the pure IR can be consumed without a browser or DCC. |
| AC2 / R2 | Separate semantic authority, editable master and runtime adapter. Reject mobile-first master limits or optimization without fidelity and performance evidence. |
| AC3 / R3 | Check frozen comparison, preserved compatibility path, test evidence and retirement condition. Reject both discarding valid behavior and preserving quality-limiting debt. |
| AC4 / R4 | Check all five ADR scopes above. Planned namespace is exactly `@lc`. DEC-003 must clear access and trademark questions before public use. Escalate conflicts to the owner; never silently substitute a namespace. |

**Promotion:** compare this record with the plan anchors in [#56](https://github.com/NeerajCodz/LC/issues/56) (§§0, 2, 3, 23, 24 and 26), reconcile QA-M0 evidence and obtain a dated owner decision. No packages, product assets or ADR approvals are published by this proposal.
