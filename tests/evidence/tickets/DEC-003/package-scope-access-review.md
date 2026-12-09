# DEC-003 · Package names and publication hold

**Draft for [issue #58](https://github.com/NeerajCodz/LC/issues/58). Decision: retain `@lc` locally; NO-GO for publication.** This is preparatory evidence, not completion of M0 or authorization to start M1. No package, organization or reservation was created, and no content was published to npm.

## Read-only public observations · 2026-12-09 UTC

Anonymous HTTP GETs to npm’s public organization page and registry metadata endpoints produced the following results. A 404 means only that this lookup returned no public package metadata. It neither rules out private packages nor establishes name eligibility. A challenge page is not an organization lookup result.

| Name | Official lookup | Observed HTTP result | Authorized control / publication decision |
|---|---|---|---|
| `@lc` | [npm org](https://www.npmjs.com/org/lc) | 403 challenge; existence/control undetermined | No authenticated org evidence; hold |
| `@lc/core` | [registry metadata](https://registry.npmjs.org/@lc%2fcore) | 404; no public metadata returned | No authenticated package/team access evidence; hold |
| `@lc/species` | [registry metadata](https://registry.npmjs.org/@lc%2fspecies) | 404; no public metadata returned | No authenticated package/team access evidence; hold |
| `@lc/three` | [registry metadata](https://registry.npmjs.org/@lc%2fthree) | 404; no public metadata returned | No authenticated package/team access evidence; hold |
| `@lc/react` | [registry metadata](https://registry.npmjs.org/@lc%2freact) | 404; no public metadata returned | No authenticated package/team access evidence; hold |
| `@lc/registry` | [registry metadata](https://registry.npmjs.org/@lc%2fregistry) | 404; no public metadata returned | No authenticated package/team access evidence; hold |
| `@lc/cli` | [registry metadata](https://registry.npmjs.org/@lc%2fcli) | 404; no public metadata returned | No authenticated package/team access evidence; hold |

## Ownership and clearance

The ticket selects the six local names. It does not record an npm administrator’s confirmation or product-name clearance. A GitHub identity, public repository and MIT code license are not npm publishing rights. Before release the owner must verify org control, team/package write permissions and the intended release identity through an authorized read-only npm view; record the date and result without tokens, emails or private member lists.

**Separate product-name decision: pending.** No qualified trademark review or signed owner clearance for “LC” / “Living Colors” in the intended markets and software/3D asset categories is on record here. [WIPO Global Brand Database](https://branddb.wipo.int/) and national registries for the intended markets are starting points, not clearance results. Record actual query, market, date, conflicts and disposition; obtain qualified review when appropriate. The owner must explicitly resolve both access and naming before publication. Do not reserve a name as a probe or select a substitute without owner direction.

## Future SDK contract (not implemented or validated here)

[Migration ticket and plan references](https://github.com/NeerajCodz/LC/issues/58): §4.2 package boundaries; §19.3 packaging and versions; §26.4 release controls.

| Local surface | Downstream acceptance evidence |
|---|---|
| core | Import in Node with no DOM, UI, renderer or framework peer. |
| species | Import an explicit species entry point, without UI or the full catalog. |
| three | Test supported Three peer versions; inspect a consumer bundle for duplicate renderer copies. |
| react | Test supported React and renderer peers together; keep browser integration out of core. |
| registry | Inject storage/network capabilities through adapters; local manifests must work offline. |
| cli | Keep Blender, renderers and exporter tools optional; basic local commands run without them. |

Before release, build and pack each package; validate explicit exports, generated types and ESM-first imports in clean Node/TypeScript consumers. Add CJS only for a demonstrated requirement. Inspect side effects, peer resolution, bundle contents and compatibility across supported versions. Version software APIs with SemVer independently of specimen, master and profile content hashes. Check a fully local install/use path with network disabled, supplying local artifacts.

Publish code and small metadata, not the entire asset catalog. Fetch large resources only when requested, verifying the manifest and checksums before use. Record provenance/trusted publishing and SBOM evidence where supported, and document unsupported controls. None of these builds, tests or release steps ran for this draft.
