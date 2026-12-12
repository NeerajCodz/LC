"""Validate a manually reviewed scope ledger; never infer child attribution."""
import argparse
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
PACKAGE = re.compile(r"(?<![A-Za-z0-9.])M\d+\.\d+(?=$|[^\w.]|\.(?:\s|$))")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def packages(row):
    return {v for a in row["package_references"] for v in a["values"]}


def validate(source, manifest):
    require(source["repository"] == "NeerajCodz/LC", "wrong repository")
    require(manifest["schema"] == 1 and
            manifest["status"] == "draft-curated-scope-not-acceptance",
            "wrong ledger kind")
    by_number = {r["number"]: r for r in source["issues"]}
    require(len(by_number) == len(source["issues"]), "duplicate source issue")
    declared = set(source["declared_packages"])
    seen = set()

    def identity(ref):
        row = by_number.get(ref["number"])
        require(row is not None, "unknown issue")
        for key in ("url", "body_sha256", "updated_at"):
            require(row[key] == ref[key], f"source identity mismatch: {key}")
        return row

    def pair(item):
        child, parent = identity(item["leaf"]), identity(item["container"])
        require(child["metadata"]["ID"] == item["ticket"], "ticket mismatch")
        require(parent["metadata"]["Completion policy"] == "container",
                "scope source is not a container")
        require(child["metadata"]["Lane"] == parent["metadata"]["Lane"] == "normal",
                "cross-lane or unsupported attribution")
        require(item["ticket"] not in seen, "duplicate/conflicting ticket")
        seen.add(item["ticket"])
        require(not packages(child), "already directly mapped; do not double count")
        return child, parent

    result = []
    for item in manifest["attributions"]:
        child, parent = pair(item)
        package = item["package"]
        require(package in declared and packages(parent) == {package},
                "undeclared or ambiguous container package")
        require(item["kind"] == "container-explicit" and
                item["basis"] == "explicit-workstream-and-named-output",
                "implicit inheritance or direct promotion forbidden")
        anchors = item["anchors"]
        require(len(anchors) == 2 and {a["role"] for a in anchors} ==
                {"workstream-scope", "named-child-output"}, "missing scope/output anchors")
        require(len({a["line"] for a in anchors}) == 2, "duplicate anchor line")
        for a in anchors:
            require(type(a["line"]) is int and a["line"] > 0 and
                    sha(a["text"]) == a["line_sha256"], "invalid anchor")
            if a["role"] == "workstream-scope":
                require(set(PACKAGE.findall(a["text"])) == {package},
                        "scope anchor is not package-specific")
            else:
                token = f'[{item["ticket"]}](https://github.com/NeerajCodz/LC/issues?'
                require(token in a["text"], "output anchor lacks exact child link")
        result.append((item["ticket"], package, item["kind"]))

    for item in manifest["unresolved"]:
        _, parent = pair(item)
        require(set(item["candidate_packages"]) == packages(parent) and
                len(item["candidate_packages"]) > 1 and
                len(item["candidate_packages"]) == len(set(item["candidate_packages"])),
                "unresolved candidate set differs from container references")
        require(bool(item["reason"]), "missing uncertainty")
    return result


def verify_raw(manifest, rows):
    """Optional body/line revalidation against separately supplied public source."""
    raw = {r.get("issue_number", r.get("number")): r for r in rows}
    require(len(raw) == len(rows), "duplicate raw issue")
    for item in manifest["attributions"] + manifest["unresolved"]:
        for key in ("leaf", "container"):
            ref = item[key]
            require(ref["number"] in raw, "missing raw source")
            row = raw[ref["number"]]
            require(sha(row["body"]) == ref["body_sha256"], "raw body changed")
        for a in item.get("anchors", []):
            lines = raw[item["container"]["number"]]["body"].splitlines()
            require(0 < a["line"] <= len(lines) and
                    lines[a["line"]-1] == a["text"], "raw anchor changed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw-issues", type=Path)
    args = parser.parse_args()
    source = json.loads((ROOT.parent / "public-source.json").read_text())
    manifest = json.loads((ROOT / "attribution.json").read_text())
    result = validate(source, manifest)
    if args.raw_issues:
        verify_raw(manifest, json.loads(args.raw_issues.read_text()))
    print(json.dumps({"attributions": result,
                      "unresolved": [r["ticket"] for r in manifest["unresolved"]],
                      "raw_verified": bool(args.raw_issues)}, sort_keys=True))
