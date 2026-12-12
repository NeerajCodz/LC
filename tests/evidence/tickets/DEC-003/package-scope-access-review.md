# DEC-003 · Package names and publication hold

**Decision record for [issue #58](https://github.com/NeerajCodz/LC/issues/58). Owner disposition: retain `@lc` for local/private workspace use only. Public npm publication: NO-GO.** Authorized npm control remains **UNKNOWN**. This disposition is not name clearance.

[QA-M0 #147](https://github.com/NeerajCodz/LC/issues/147) is now complete. The adopted architecture and private workspace permit local development, not npm scope ownership or trademark use. This update records limited public diligence; it does not reopen the baseline gate or certify the public SDK. No package, organization or reservation was created, no access was changed, and no content was published to npm.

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

These are retained **2026-12-09** results, not refreshed registry responses from the December 11 trademark/product-name pass. There is still no authenticated organization, maintainer, team or package-write view in this record. Exact scope existence/control and the authorized release identity therefore remain UNKNOWN, separately from the six historical public-package lookups.

## Narrow product/trademark observations · 2026-12-11, 13:44–13:53 UTC

The following results were inspected through official public search interfaces. Search-hit counts describe displayed responses to the stated queries, not the number of relevant conflicting rights or exact word-mark matches. Only the listed examples were examined; this is not an exhaustive jurisdiction/class search, a legal opinion, or a conclusion about infringement, ownership, registrability or clearance.

| Official source and query | Dated observation | Limit and disposition |
|---|---|---|
| [USPTO Trademark Search](https://tmsearch.uspto.gov/search/search-results), `Living Colors`, all classes | Returned examples included Takara Bio application **75322493**, displayed **LIVE/REGISTERED**, class **001**, and Signify application **79053325**, displayed **DEAD/CANCELLED**, class **011**. | Different goods/classes and displayed statuses are not a legal comparison with LC. Broadened result totals are not exact-name counts; no clearance follows. |
| [USPTO Trademark Search](https://tmsearch.uspto.gov/search/search-results), `LC`, class **009**, coordinated-class expansion off | **152 displayed mixed results**; inspected examples included Japan Aviation application **79359881** and Harman application **77363474**, both displayed **LIVE/REGISTERED**. | These are returned examples, not 152 identical LC marks. No separate USPTO class **042** query was completed. |
| [WIPO Global Brand Database](https://branddb.wipo.int/en), exact-expression setting for `Living Colors` | **46 displayed results**; inspected examples included Takara record **1084337**, displayed **in force**, and India record **2547789**, displayed **Registered** alongside a **2023 expiry**. | The India status/expiry discrepancy was not resolved. These historical/database displays are not proof of current national protection or a new registration right. |
| [WIPO Global Brand Database](https://branddb.wipo.int/en), exact-expression setting for `LC`, Nice **42** | **83 displayed results**; inspected examples included EU figurative **LAPSECHAIN 018086616**, shown registered through **2029** with classes **9/42**, and **LendingClub 1384651**, displayed **in force**. | Returned labels and figurative marks do not establish exact word-mark equivalence. This is a limited result inspection, not complete software or 3D-asset coverage. |
| [IP India public trademark search](https://tmrsearch.ipindia.gov.in/tmrpublicsearch/) | The portal required **OTP and CAPTCHA** before the national search could proceed. | **No Indian national query completed.** WIPO's returned India record is not a substitute for that check. |
| [Apple App Store: Living Colors Pro](https://apps.apple.com/ca/app/living-colors-pro/id935569369?platform=ipad) | Official product listing attributed to **Joachim Wolffram**, described as **Interactive Generative Art**. | Product-name ambiguity relevant to a creative-software name check; an App Store listing is not trademark registration or ownership evidence. |
| [Takara official product catalog](https://catalog.takara-bio.co.jp/product/basic_info.php?unitid=U100004743) and [Signify's 2013 Philips announcement](https://www.signify.com/en-gb/our-company/news/press-release-archive/2013/20130807-philips-expands-the-smart-world-of-hue) | Official product/manufacturer sources document existing Living Colors/LivingColors naming uses. | Product context only. A manufacturer page or old announcement does not establish current trademark scope or a legal conflict. |

The search entrypoints above are deliberately supplied with the query and public record numbers so another reviewer can repeat the limited searches. No stable record-detail permalink is claimed. No private session links, credentials or account/member details are included. No source was contacted, no login/OTP action was taken, and no legal or registry service was commissioned.

## Access, owner disposition and remaining limits

The six planned package names remain unchanged. A GitHub identity, public repository, local package manifest, architecture endorsement or MIT code license does not establish npm publication authority or trademark rights. The adopted library-first architecture and `@lc/core` private workspace use are **not** a dated owner disposition accepting this DEC-003 naming/access review.

Before any public package release, obtain authorized read-only evidence of scope control, relevant team/package write permissions and the intended release identity. Record the date and outcome without tokens, emails or private member lists. Separately determine the relevant markets and goods/services and obtain further product/trademark diligence or qualified review where appropriate. The observations above neither clear the name nor require selecting a replacement by themselves.

**Owner decision · 2026-12-12 IST.** NeerajCodz approved retaining the six planned `@lc` package names for local/private workspace use only. No replacement scope was selected, and the GitHub repository will not be renamed as part of this decision. Public npm publication remains on HOLD until authorized scope control is verified and the product-name and trademark overlaps are revisited.

Independent review is required before treating this record as completion of #58. The owner selected a local-only publication hold; that decision does not turn unknown npm control or the limited search into clearance. Nothing here changes repository visibility or authorizes package probes, reservations, rights-holder outreach or distribution of third-party assets.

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
