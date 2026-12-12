"""Generate the global flower inventory from a checksum-pinned WFO ColDP release.

Python standard library only. The archive remains outside the application bundle.
Never infer acceptance from a name string: taxon.tsv supplies accepted usages.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import html
import io
import json
import re
import tempfile
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Changing WFO source metadata or archive bytes requires an explicit reviewed
# edition change, not an altered manifest or an on-demand network fetch.
PINNED_SOURCE_SHA256 = "52109d9d5fce352652fce1a12ab2ce7cd7dd35fd7844511285c1c14722a56776"
PINNED_ARCHIVE_SHA256 = "75f1ad1f371978c9e46f3044152c07ed276fe57be9fb9a15b3621b19cf231987"


@dataclass(frozen=True)
class Taxon:
    id: str
    parent: str
    name_id: str
    name: str
    rank: str
    extinct: bool = False


@dataclass(frozen=True)
class Lineage:
    flowering: bool
    family: str
    species_level: bool


def classify(taxa: dict[str, Taxon], root: str, external_roots: dict[str, str] | None = None) -> dict[str, Lineage]:
    """Follow complete parent chains; reject missing parents and cycles."""
    if root not in taxa or taxa[root].name != "Angiosperms":
        raise ValueError("Pinned Angiosperms root is missing or renamed")
    result: dict[str, Lineage] = {}
    for parent, child in (external_roots or {}).items():
        children = {node.id for node in taxa.values() if node.parent == parent}
        if parent in taxa or children != {child} or taxa[child].rank != "kingdom" or taxa[child].name != "Plantae":
            raise ValueError(f"Unexpected external nomenclatural boundary: {parent}")
        result[parent] = Lineage(False, "", False)
    for identity in taxa:
        chain: list[str] = []
        visited: set[str] = set()
        cursor = identity
        while cursor and cursor not in result:
            if cursor in visited:
                raise ValueError(f"Taxonomic cycle at {cursor}")
            if cursor not in taxa:
                raise ValueError(f"Missing parent {cursor} for {identity}")
            visited.add(cursor)
            chain.append(cursor)
            cursor = taxa[cursor].parent
        lineage = result[cursor] if cursor else Lineage(False, "", False)
        for item in reversed(chain):
            node = taxa[item]
            lineage = Lineage(
                lineage.flowering or item == root,
                node.name if node.rank == "family" else lineage.family,
                lineage.species_level or node.rank == "species",
            )
            result[item] = lineage
    return result


def digest(path: Path, algorithm: str) -> str:
    hasher = hashlib.new(algorithm)
    with path.open("rb") as stream:
        while block := stream.read(1024 * 1024):
            hasher.update(block)
    return hasher.hexdigest()


def validate_source_claims(source: dict) -> None:
    if source.get("authority", "WFO") != "WFO" or source.get("license") != "CC0-1.0":
        raise ValueError("Unverified WFO source authority or license")


def load_pinned_source(path: Path) -> dict:
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != PINNED_SOURCE_SHA256:
        raise ValueError("Unverified WFO source manifest; review its exact edition and update the integrity pins")
    source = json.loads(raw)
    validate_source_claims(source)
    return source


def ensure_archive(source: dict) -> Path:
    target = ROOT / "dist/taxonomy" / source["archive"]
    if not target.is_file():
        raise ValueError("Archive unavailable; stage the exact verified publisher archive in dist/taxonomy/ first")
    if (
        target.stat().st_size != source["bytes"]
        or digest(target, "md5") != source["md5"]
        or digest(target, "sha256") != PINNED_ARCHIVE_SHA256
    ):
        raise ValueError(f"Unverified archive at {target}; no documentation was changed")
    return target


# Exact headers for the checksum-pinned archive. Minimal forms are accepted only
# by explicitly unpinned in-memory fixtures, never by the executable importer.
PINNED_HEADERS = {
    "taxon.tsv": (
        "ID", "alternativeID", "nameID", "parentID", "accordingToID", "scrutinizer",
        "scrutinizerID", "scrutinizerDate", "referenceID", "extinct", "link",
    ),
    "name.tsv": (
        "ID", "alternativeID", "basionymID", "scientificName", "authorship", "rank",
        "uninomial", "genus", "infragenericEpithet", "specificEpithet",
        "infraspecificEpithet", "code", "referenceID", "publishedInYear", "link",
    ),
    "synonym.tsv": ("ID", "taxonID", "nameID", "accordingToID", "referenceID", "link"),
}
FIXTURE_HEADERS = {
    "taxon.tsv": ("ID", "parentID", "nameID", "extinct"),
    "name.tsv": ("ID", "scientificName", "rank"),
}
TAXON_FIELDS = {"ID", "parentID", "nameID", "extinct"}
NAME_FIELDS = {"ID", "scientificName", "rank"}
SYNONYM_FIELDS = set(PINNED_HEADERS["synonym.tsv"])


def rows(archive: zipfile.ZipFile, filename: str, required: set[str], *, pinned: bool = False):
    matches = [entry for entry in archive.infolist() if entry.filename == filename]
    if len(matches) != 1:
        raise ValueError(f"Missing or duplicate {filename} archive member")
    with archive.open(matches[0]) as binary:
        with io.TextIOWrapper(binary, encoding="utf-8-sig", newline="") as text:
            reader = csv.reader(text, delimiter="\t", strict=True)
            headers = (PINNED_HEADERS[filename],)
            if not pinned and filename in FIXTURE_HEADERS:
                headers += (FIXTURE_HEADERS[filename],)
            try:
                header = tuple(next(reader, ()))
                if header not in headers or not required.issubset(header):
                    raise ValueError(f"Unexpected {filename} schema")
                for row in reader:
                    if len(row) != len(header):
                        raise ValueError(f"Malformed {filename} row at line {reader.line_num}")
                    yield dict(zip(header, row, strict=True))
            except csv.Error as error:
                raise ValueError(f"Malformed {filename} row at line {reader.line_num}") from error


def read_taxa(archive: zipfile.ZipFile, *, pinned: bool = False) -> dict[str, Taxon]:
    usages: dict[str, dict] = {}
    for row in rows(archive, "taxon.tsv", TAXON_FIELDS, pinned=pinned):
        if not row["ID"].strip() or not row["nameID"].strip():
            raise ValueError("Missing accepted taxon or name ID")
        if row["ID"] in usages:
            raise ValueError(f"Duplicate accepted taxon ID: {row['ID']}")
        if row["extinct"] not in {"false", "true"}:
            raise ValueError(f"Invalid extinct flag for {row['ID']}")
        usages[row["ID"]] = {key: row[key] for key in ["ID", "parentID", "nameID", "extinct"]}
    wanted = {row["nameID"] for row in usages.values()}
    names: dict[str, tuple[str, str]] = {}
    for row in rows(archive, "name.tsv", NAME_FIELDS, pinned=pinned):
        if row["ID"] in wanted:
            if row["ID"] in names:
                raise ValueError(f"Duplicate name ID: {row['ID']}")
            if not row["scientificName"].strip() or not row["rank"].strip():
                raise ValueError(f"Missing scientific name or rank: {row['ID']}")
            names[row["ID"]] = (row["scientificName"], row["rank"])
    missing = wanted - names.keys()
    if missing:
        raise ValueError(f"Missing names for accepted usages: {sorted(missing)[:5]}")
    return {identity: Taxon(identity, row["parentID"], row["nameID"],
                            *names[row["nameID"]], row["extinct"] == "true")
            for identity, row in usages.items()}


def is_inventory_target(lineage: Lineage) -> bool:
    return lineage.flowering and lineage.species_level


def normalized(name: str) -> str:
    return " ".join(name.replace("×", " × ").split()).casefold()


def build_mapping_report(
    archive: zipfile.ZipFile,
    taxa: dict[str, Taxon],
    lineage: dict[str, Lineage],
    catalog: list[dict],
    source: dict,
    audit: dict,
    *,
    pinned: bool = False,
) -> dict:
    """Return review candidates only; never choose or create an LC identity."""
    validate_source_claims(source)
    studies = {}
    for item in catalog:
        slug, scientific = item.get("slug"), item.get("scientificName")
        if not isinstance(slug, str) or not slug or slug != slug.strip():
            raise ValueError("Missing or malformed catalog slug")
        if slug in studies:
            raise ValueError(f"Duplicate catalog slug: {slug}")
        if not isinstance(scientific, str) or not scientific.strip():
            raise ValueError(f"Missing catalog scientific name: {slug}")
        studies[slug] = scientific
    wanted = {normalized(value) for value in studies.values()}
    targets = {
        identifier for identifier, lin in lineage.items() if is_inventory_target(lin)
    }
    by_name: dict[str, list[dict]] = defaultdict(list)

    def append_candidate(target: Taxon, name_id: str, scientific: str, synonym: dict | None):
        by_name[normalized(scientific)].append({
            "kind": "accepted-name" if synonym is None else "synonym",
            "taxonId": target.id,
            "acceptedNameId": target.name_id,
            "acceptedName": target.name,
            "rank": target.rank,
            "matchedNameId": name_id,
            "matchedScientificName": scientific,
            "synonym": synonym,
        })

    for identifier in targets:
        target = taxa[identifier]
        if normalized(target.name) in wanted:
            append_candidate(target, target.name_id, target.name, None)

    # Retain full membership, but only materialize strings for candidate names.
    # Reference/according-to IDs are publisher locators, not granted permissions
    # or a new copy of source treatment records.
    name_ids = set()
    wanted_names = {}
    for row in rows(archive, "name.tsv", NAME_FIELDS, pinned=pinned):
        identifier = row["ID"]
        if not identifier.strip() or not row["scientificName"].strip() or not row["rank"].strip():
            raise ValueError("Missing name identifier, scientific name or rank")
        if identifier in name_ids:
            raise ValueError(f"Duplicate name ID: {identifier}")
        name_ids.add(identifier)
        if normalized(row["scientificName"]) in wanted:
            wanted_names[identifier] = row["scientificName"]

    synonym_ids = set()
    for row in rows(archive, "synonym.tsv", SYNONYM_FIELDS, pinned=pinned):
        identifier, target_id, name_id = row["ID"], row["taxonID"], row["nameID"]
        if not identifier.strip():
            raise ValueError("Missing synonym ID")
        if identifier in synonym_ids:
            raise ValueError(f"Duplicate synonym ID: {identifier}")
        synonym_ids.add(identifier)
        if target_id not in taxa:
            raise ValueError(f"Missing accepted taxon for synonym {identifier}: {target_id}")
        if name_id not in name_ids:
            raise ValueError(f"Missing synonym name for {identifier}: {name_id}")
        if target_id in targets and name_id in wanted_names:
            append_candidate(taxa[target_id], name_id, wanted_names[name_id], {
                "id": identifier,
                "accordingToId": row["accordingToID"] or None,
                "referenceId": row["referenceID"] or None,
            })

    def candidate_key(c: dict) -> tuple:
        return (c["taxonId"], c["kind"], c["matchedNameId"], (c["synonym"] or {}).get("id", ""))

    memberships: dict[str, set[str]] = defaultdict(set)
    results = []
    for slug, scientific in sorted(studies.items()):
        candidates = sorted(by_name[normalized(scientific)], key=candidate_key)
        identifiers = sorted({c["taxonId"] for c in candidates})
        for target in identifiers:
            memberships[target].add(slug)
        results.append({
            "slug": slug,
            "scientificName": scientific,
            "candidateTaxonIds": identifiers,
            "candidates": candidates,
            "identityAssertion": None,
        })
    shared = {target: sorted(slugs) for target, slugs in memberships.items() if len(slugs) > 1}
    for row in results:
        identifiers = row["candidateTaxonIds"]
        kinds = {c["kind"] for c in row["candidates"]}
        if not identifiers:
            status = "unresolved"
        elif len(identifiers) > 1:
            status = "conflicting-candidates"
        elif identifiers[0] in shared:
            status = "shared-target-candidate"
        elif kinds == {"accepted-name"}:
            status = "accepted-name-candidate"
        elif kinds == {"synonym"}:
            status = "synonym-candidate"
        else:
            status = "mixed-name-candidate"
        row["status"] = status

    return {
        "schema": "lc-wfo-mapping-candidates/1",
        "purpose": "WFO dataset candidates for human review, not LC identities or release permissions",
        "source": {**source, "authority": "WFO"},
        "inputs": {key: audit[key] for key in ("archiveSha256", "catalogSha256", "documentSha256")},
        "studies": results,
        "sharedTargets": [
            {"taxonId": target, "studySlugs": slugs} for target, slugs in sorted(shared.items())
        ],
        "limits": [
            "Catalog slugs are route keys, not minted specimen or taxon IDs.",
            "Accepted and synonym string matches do not resolve a specimen identity or conflicting authorities.",
            "No work was done to merge external authority treatments or to change historical identity decisions.",
            "Dataset terms do not grant rights to code, captures, reference media or generated assets.",
        ],
    }


def escape(text: str) -> str:
    return html.escape(text, quote=False).replace("|", "\\|").replace("\n", " ")


def generate(taxa: dict[str, Taxon], lineage: dict[str, Lineage], catalog: list[dict], source: dict):
    plants = [node for node in taxa.values() if is_inventory_target(lineage[node.id])]
    families: dict[str, list[Taxon]] = defaultdict(list)
    name_index: dict[str, list[Taxon]] = defaultdict(list)
    for node in plants:
        families[lineage[node.id].family or "Unplaced flowering plants"].append(node)
        name_index[normalized(node.name)].append(node)
    rank_counts = Counter(node.rank for node in plants)
    # Keep all contenders for an accepted ID. The historic per-target annotation
    # is retained only when exactly one authored study points to it.
    matches: dict[str, list[str]] = defaultdict(list)
    exact_matches = []
    for specimen in catalog:
        found = name_index.get(normalized(specimen["scientificName"]), [])
        exact = found[0] if len(found) == 1 else None
        exact_matches.append((specimen, exact))
        if exact:
            matches[exact.id].append(specimen["slug"])
    unique_matches = {identifier: slugs[0] for identifier, slugs in matches.items() if len(slugs) == 1}
    current = []
    for specimen, exact in exact_matches:
        if exact is None:
            status = "Taxonomic mapping requires review"
        elif exact.id not in unique_matches:
            status = f"Taxonomic mapping requires review: multiple authored studies share candidate `{exact.id}`"
        else:
            status = f"Exact accepted-name match: `{exact.id}`"
        current.append(f"| [{escape(specimen['name'])}](http://localhost:1607/flower/{specimen['slug']}/) | {escape(specimen['scientificName'])} | {status} |")
    species = rank_counts.get("species", 0)
    lines = [
        "# FLOWERS · Project LC global inventory", "",
        "Project LC's mission is to create every flower as a realistic interactive specimen. This inventory supports that ongoing work; it does not claim the mission is complete.", "",
        f"Source: [{source['title']}]({source['record']}), DOI `{source['doi']}`, licensed {source['license']}. This is a pinned taxonomic snapshot, not a live or final census of the world's flowers.", "",
        f"This file enumerates **{species:,} accepted flowering-plant species** and **{len(plants)-species:,} accepted taxa below species**, grouped by {len(families):,} family headings. Inclusion follows the complete parent chain beneath WFO's `Angiosperms` taxon `{source['angiospermRoot']}`. Grasses, sedges, trees and inconspicuous flowers are included.", "",
        "## Status and scope", "",
        "Every entry below is an inventory target. An `authored study` annotation means a current LC specimen has an exact, unambiguous scientific-name match; it does **not** establish accurate anatomy, calibrated physics, full cultivar coverage or scientific validation. Entries without that annotation have no matched implemented specimen.", "",
        "Synonyms are alternative names, not additional accepted species, and are not duplicated here. Unplaced/unresolved names outside the accepted classification, unrecorded species and horticultural cultivars absent from this release remain coverage gaps. Existing ornamental or hybrid concepts with no exact match stay explicitly unmapped. Exact string matching is a review aid, not a taxonomic identification claim.", "",
        "The full objective still requires species-specific organ geometry, pigments, pollen, foliage, stems, opening motion and validated physical behavior. Current models use authored dynamics; none is certified here as an exact biological simulation. Anatomical references alone cannot supply measured elastic properties, damping or drag coefficients.", "",
        "## Current interactive studies", "",
        "Generated from `lib/flowers/catalog.ts`; genus or ornamental studies never mark all related species implemented.", "",
        "| Study | Catalog scientific name | Taxonomic mapping |", "| --- | --- | --- |",
        *current, "",
        "## Reproduce and audit", "",
        "Run `npm run flowers:inventory` to export the current app catalog and regenerate this document. The importer uses Python 3.10+ and the standard library, verifies the publisher's archive size/MD5, validates every parent chain, and writes a SHA-256 provenance manifest at `data/taxonomy/inventory.json`. The downloaded archive stays in ignored `dist/taxonomy/` and is never bundled into the app.", "",
        "Run `npm run flowers:check` to rebuild in memory and compare the inventory and manifest against the same verified archive and current catalog. `npm run test:taxonomy` exercises classification failures and coverage boundaries with small fixtures. Do not hand-edit generated entries. Update the pinned source deliberately when a newer release is reviewed.", "",
        "This large file contains the complete selected snapshot for local search. Search a binomial or WFO ID with `rg`; WFO IDs resolve at `https://list.worldfloraonline.org/<ID>`. The family index provides section links. The application does not import this document.", "",
        "## Family index", "", "| Family | Inventory taxa |", "| --- | ---: |",
    ]
    for family in sorted(families):
        anchor = re.sub(r"[^a-z0-9 -]", "", family.lower()).replace(" ", "-")
        lines.append(f"| [{escape(family)}](#{anchor}) | {len(families[family]):,} |")
    lines += ["", "## Complete accepted flowering-plant inventory", ""]
    for family in sorted(families):
        lines += [f"### {escape(family)}", ""]
        for node in sorted(families[family], key=lambda n: (normalized(n.name), n.id)):
            label = "" if node.rank == "species" else f" · {escape(node.rank)}"
            label += " · source flags extinct" if node.extinct else ""
            label += f" · authored study: `{unique_matches[node.id]}`" if node.id in unique_matches else ""
            lines.append(f"- {escape(node.name)} — `{node.id}`{label}")
        lines.append("")
    document = "\n".join(lines)
    audit = {
        "source": source,
        "acceptedTaxaInArchive": len(taxa),
        "inventoryTaxa": len(plants),
        "ranks": dict(sorted(rank_counts.items())),
        "familyHeadings": len(families),
        "matchedAuthoredStudies": len(unique_matches),
        "catalogStudies": len(catalog),
        "exactBiologicalSimulationVerified": False,
        "documentSha256": hashlib.sha256(document.encode("utf-8")).hexdigest(),
        "catalogSha256": hashlib.sha256(json.dumps(catalog, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest(),
    }
    return document, audit


def build_target_index(
    taxa: dict[str, Taxon], lineage: dict[str, Lineage], source: dict, audit: dict,
) -> dict:
    """Index the same accepted source targets; never attach LC identities."""
    selected = sorted(
        (node for node in taxa.values() if is_inventory_target(lineage[node.id])),
        key=lambda node: node.id,
    )
    if len(selected) != audit["inventoryTaxa"]:
        raise ValueError("WFO target membership disagrees with the verified inventory count")
    membership = hashlib.sha256()
    targets = []
    for node in selected:
        # Keep exact source spellings. These separators are reserved by the
        # membership digest preimage and cannot occur inside a field.
        if any(ch in field for field in (node.id, node.rank) for ch in "\t\r\n"):
            raise ValueError("WFO target identifier or rank includes a membership delimiter")
        membership.update(f"{node.id}\t{node.rank}\n".encode("utf-8"))
        targets.append({"taxonId": node.id, "rank": node.rank})
    return {
        "schema": "lc-tax003-target-index/1",
        "source": {
            "authority": "WFO",
            "version": source["version"],
            "archiveSha256": audit["archiveSha256"],
            "documentSha256": audit["documentSha256"],
        },
        "count": len(targets),
        "membershipSha256": membership.hexdigest(),
        "targets": targets,
    }


def replace_outputs(outputs: dict[Path, bytes]) -> None:
    """Stage every changed file and recover earlier replacements on rename error.

    This guards ordinary synchronous output failures, not process-crash
    atomicity across multiple filesystem entries.
    """
    staging = []
    plans = {}
    replaced = []

    def stage(path: Path, content: bytes, mode: int | None) -> Path:
        with tempfile.NamedTemporaryFile(
            dir=path.parent, prefix=f".{path.name}.", suffix=".tmp", delete=False,
        ) as stream:
            temporary = Path(stream.name)
            staging.append(temporary)
            stream.write(content)
        if mode is not None:
            temporary.chmod(mode)
        return temporary

    try:
        for path, content in outputs.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            previous = path.read_bytes() if path.exists() else None
            if previous == content:
                continue
            mode = path.stat().st_mode & 0o777 if previous is not None else None
            backup = stage(path, previous, mode) if previous is not None else None
            plans[path] = (stage(path, content, mode), backup)
        for path, (temporary, _backup) in plans.items():
            temporary.replace(path)
            replaced.append(path)
    except OSError as original_error:
        failures = []
        for path in reversed(replaced):
            try:
                backup = plans[path][1]
                if backup is None:
                    path.unlink()
                else:
                    backup.replace(path)
            except OSError as rollback_error:
                failures.append(f"{path}: {rollback_error}")
                # Keep recoverable backup bytes if rollback itself fails.
                backup = plans[path][1]
                if backup is not None:
                    staging.remove(backup)
        if failures:
            raise OSError("Inventory replacement failed; recovery also failed: " + "; ".join(failures)) from original_error
        raise
    finally:
        for temporary in staging:
            try:
                temporary.unlink(missing_ok=True)
            except OSError:
                # Do not mask the exact output or recovery error.
                pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument(
        "--mapping-report", action="store_true",
        help="verify the existing inventory and emit an ignored WFO candidate report",
    )
    mode.add_argument(
        "--target-index", action="store_true",
        help="verify the existing inventory and emit an ignored WFO target-only index",
    )
    args = parser.parse_args()
    check = args.check or args.mapping_report or args.target_index
    source = load_pinned_source(ROOT / "data/taxonomy/source.json")
    archive = ensure_archive(source)
    catalog = json.loads((ROOT / "dist/taxonomy/catalog.json").read_text(encoding="utf-8"))
    # Review every required source table in every mode before replacing any
    # tracked output or a previous candidate report.
    with zipfile.ZipFile(archive) as zipped:
        taxa = read_taxa(zipped, pinned=True)
        lineage = classify(taxa, source["angiospermRoot"], source.get("externalRoots"))
        document, audit = generate(taxa, lineage, catalog, source)
        audit["archiveSha256"] = PINNED_ARCHIVE_SHA256
        report = build_mapping_report(zipped, taxa, lineage, catalog, source, audit, pinned=True)
    outputs = {
        ROOT / "docs/FLOWERS.md": document,
        ROOT / "data/taxonomy/inventory.json": json.dumps(audit, indent=2, ensure_ascii=False) + "\n",
    }
    encoded_outputs = {path: content.encode("utf-8") for path, content in outputs.items()}
    if check:
        for path, content in encoded_outputs.items():
            if not path.is_file() or path.read_bytes() != content:
                raise ValueError(f"Stale generated inventory: {path}")
    else:
        replace_outputs(encoded_outputs)
    if args.mapping_report:
        target = ROOT / "dist/taxonomy/wfo-mapping-candidates.json"
        content = (json.dumps(report, indent=2, ensure_ascii=False, sort_keys=True) + "\n").encode("utf-8")
        replace_outputs({target: content})
    if args.target_index:
        target = ROOT / "dist/taxonomy/wfo-target-index.json"
        index = build_target_index(taxa, lineage, source, audit)
        content = (json.dumps(index, ensure_ascii=True, separators=(",", ":")) + "\n").encode("ascii")
        replace_outputs({target: content})
    print(json.dumps({key: audit[key] for key in ["inventoryTaxa", "ranks", "familyHeadings", "matchedAuthoredStudies"]}))


if __name__ == "__main__":
    main()
