"""Offline, read-only BAS-EPIC index of pinned first-parent main history."""
import hashlib
import json
import re
import posixpath
import math
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = "tests/evidence/tickets/"
SNAPSHOT = "46a4c754bfa790acc3bb4dbc8d5f7c598f6e43ce"
SOURCE = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5"


def git(*args):
    return subprocess.check_output(["git", *args], cwd=HERE.parents[3])


def require(ok, message):
    if not ok:
        raise ValueError(message)


def artifact_path(base, entry):
    require(isinstance(entry, str) and not entry.startswith("/"), "Absolute artifact path")
    path = posixpath.normpath(posixpath.join(posixpath.dirname(base), entry))
    require(path not in (".", "..") and not path.startswith("../"), "Artifact escapes child root")
    return path


def pointer(document, path):
    require(isinstance(path, str) and path.startswith("/"), "Malformed witness pointer")
    try:
        for token in path[1:].split("/"):
            token = token.replace("~1", "/").replace("~0", "~")
            if isinstance(document, list):
                require(re.fullmatch(r"0|[1-9][0-9]*", token) is not None, "Malformed array index")
                document = document[int(token)]
            else:
                document = document[token]
    except (KeyError, ValueError, IndexError, TypeError):
        raise ValueError("Unresolvable witness pointer") from None
    require(document is not None, "Null witness")
    return document


def reconciled_coverage(read, hashes):
    coverage = json.loads(read("reconciliation/coverage.json"))
    require(coverage["v1Source"] == SOURCE, "Reconciliation source mismatch")
    dims = ("localGeometry", "perHeadMeshHashes", "organMorphology", "poseOrMorph", "timedSolver", "visual")
    documents = {}
    prefix = ROOT + "BAS-003/"
    for name, source in coverage["sources"].items():
        require(name.startswith(ROOT), "Unexpected reconciliation path")
        content = git("show", f"{coverage['evidenceCommit']}:{name}")
        require(hashlib.sha256(content).hexdigest() == source["sha256"], "Reconciliation source digest")
        require(git("rev-parse", f"{coverage['evidenceCommit']}:{name}").decode().strip() == source["blob"], "Reconciliation blob")
        if name.startswith(prefix):
            require(hashes.get(name[len(prefix):]) == source["sha256"], "Historical witness changed")
        if name.endswith(".json"):
            documents[name] = json.loads(content)
    catalog = coverage["catalog"]
    require(len(catalog) == 87, "Unexpected reconciliation catalog")
    counts = dict.fromkeys(dims, 0)
    for slug, row in catalog.items():
        require(row["source"] in documents and set(row["witnesses"]) == set(dims), "Malformed witness source or dimensions")
        document = documents[row["source"]]
        if row["record"]:
            pointer(document, row["record"])
        for dim, witness in row["witnesses"].items():
            if witness is not None:
                pointer(document, witness)
                counts[dim] += 1
    require(counts == coverage["count"] and counts["visual"] == 0, "Reconciliation counts or unsupported visual")
    return catalog, counts


MOTION_SLUGS = {
    "rare-five": {"bat-flower", "gloriosa", "jade-vine", "kangaroo-paw", "nigella"},
    "specimen-geometry": {"bougainvillea", "carnation", "foxglove", "plumeria", "sweet-pea"},
    "ten-specimen": {"hellebore", "primrose", "petunia", "lily-of-the-valley", "snowdrop", "gladiolus", "delphinium", "alstroemeria", "gerbera", "zinnia"},
}


def motion_cases(data, expected):
    if isinstance(data, dict):
        require(data.get("revision") == SOURCE, "Motion wrapper source mismatch")
        data = data["records"]
    require(isinstance(data, list), "Motion records must be a list")
    pairs = set()
    for row in data:
        require(row["revision"] == SOURCE, "Motion source mismatch")
        pair = (row["slug"], row["budget"])
        require(pair not in pairs, "Duplicate motion case")
        pairs.add(pair)
        require(row["steps"] == 90 and row["stepSeconds"] == 1/60, "Wrong motion step")
        require(row["sha256"], "Missing motion source hashes")
        for source, digest in row["sha256"].items():
            require(hashlib.sha256(git("show", f"{SOURCE}:{source}")).hexdigest() == digest, "Motion source digest")
        points = row["checkpoints"]
        require([p["completedSteps"] for p in points] == [0, 1, 30, 60, 90], "Missing or reordered checkpoints")
        for point in points:
            for field in ("positionsSHA256", "previousSHA256", "velocitySHA256"):
                require(re.fullmatch(r"[0-9a-f]{64}", point[field]) is not None, "Malformed state digest")
    require(pairs == {(s, b) for s in expected for b in ("desktop", "constrained")}, "Missing or unknown motion case")
    return sorted(expected)


def hosted_commands(read, hashes):
    result = {}
    for name in ("benchmark", "behavior"):
        fields = {ext: f"hosted/{name}.{ext}" for ext in ("stdout", "stderr", "exit", "start", "end")}
        require(all(p in hashes for p in fields.values()), "Missing hosted output")
        code = int(read(fields["exit"]).strip())
        require(code == 0, "Nonzero hosted command")
        result[name] = dict(fields)
        result[name]["exit"] = code
        result[name]["exitArtifact"] = fields["exit"]
    benchmark = json.loads(read("hosted/benchmark.stdout"))
    expected = {(s, t) for s in ("gazania", "salvia", "nicotiana", "lantana", "echinacea") for t in ("desktop", "constrained")}
    rows = benchmark["results"]
    require(len(rows) == 10 and {(r["name"], r["device"]) for r in rows} == expected, "Hosted matrix incomplete")
    for row in rows:
        require(len(row["samplesMs"]) == 60 and all(isinstance(x, (int, float)) and math.isfinite(x) and x >= 0 for x in row["samplesMs"]), "Hosted timing samples invalid")
    require(re.search(r"(?:#|ℹ) tests 21\b", read("hosted/behavior.stdout").decode()) and re.search(r"(?:#|ℹ) fail 0\b", read("hosted/behavior.stdout").decode()), "Hosted behavioral counts")
    return result


def build(snapshot=None):
    snapshot = snapshot or SNAPSHOT
    children = []
    for number in range(14, 19):
        root = ROOT + f"BAS-{number-13:03d}/"
        row = dict(issue=number, root=root, evidence="missing-at-snapshot")
        children.append(row)
        names = git("ls-tree", "-r", "--name-only", snapshot, "--", root).decode().splitlines()
        if not names:
            continue
        commit = git("log", "-1", "--first-parent", "--format=%H", snapshot, "--", root).decode().strip()

        def read(name):
            return git("show", f"{commit}:{root}{name}")

        hashes = {n[len(root):]: hashlib.sha256(read(n[len(root):])).hexdigest() for n in names}
        for checksum in (n for n in hashes if Path(n).name == "SHA256SUMS"):
            manifest = {}
            for line in read(checksum).decode().splitlines():
                sha, entry = line.split("  ", 1)
                name = artifact_path(checksum, entry)
                if name in manifest or hashes.get(name) != sha:
                    raise ValueError(f"Invalid digest: {root}{name}")
                manifest[name] = sha
            if number in (14, 15) and set(manifest) != set(hashes) - {checksum}:
                raise ValueError(f"Incomplete child manifest: {root}")
        row.update(evidence="merged-receipt", evidenceMainCommit=commit, artifactsSHA256=hashes)
        if number == 14:
            rev = read("capture.txt").decode().split("$ git rev-parse HEAD\n", 1)[1].splitlines()[0]
            row["catalogCounts"] = json.loads(read("inventory.json"))["counts"]
        elif number == 15:
            rev = json.loads(read("environment.json"))["revision"]
            runs = {}
            for path in ("matrix.json", "retry/matrix.json", "supplement.json"):
                runs[path] = []
                for record in json.loads(read(path)):
                    log = str(Path(path).parent / record["log"])
                    if record["revision"] != rev or hashes.get(log) != record["logSHA256"]:
                        raise ValueError(f"Source or log mismatch: {root}{path}")
                    runs[path].append(dict(command=record["command"], status=record["status"], log=log))
            row["recordedRuns"] = runs
        elif number == 16:
            pilot = json.loads(read("receipt.json"))
            rev = pilot["revision"]
            catalog = {r["slug"] for r in pilot["coverage"]}
            by_file = {"receipt.json": sorted(r["slug"] for r in pilot["coverage"]
                                              if not r["geometry"].startswith("omitted"))}
            if "reconciliation/coverage.json" in hashes:
                reconciled, counts = reconciled_coverage(read, hashes)
                require(set(reconciled) == catalog, "Catalog reconciliation mismatch")
                supplemental = {}
                timed = {s for s, r in reconciled.items() if r["witnesses"]["timedSolver"] is not None}
                for path in sorted(n for n in hashes if n.startswith("motion-cohorts/") and n.endswith("checkpoints.json")):
                    cohort = path.split("/")[1]
                    require(cohort in MOTION_SLUGS, "Unknown motion cohort")
                    slugs = motion_cases(json.loads(read(path)), MOTION_SLUGS[cohort])
                    supplemental[path] = slugs
                    timed.update(slugs)
                counts["timedSolver"] = len(timed)
                row.update(evidence="partial-merged-receipt", historicalReconciliation="reconciliation/coverage.json",
                           coverageCounts=counts, supplementalMotion=supplemental,
                           withoutMergedCpuSample=sorted(s for s, r in reconciled.items() if not (r["witnesses"]["localGeometry"] or r["witnesses"]["perHeadMeshHashes"])),
                           withoutTimedSolver=sorted(catalog - timed),
                           limitation="Separate scoped CPU dimensions; no fresh visual evidence or milestone verdict.")
            else:
                for path in sorted(n for n in hashes if n.endswith(".json") and n != "receipt.json"):
                    d = json.loads(read(path))
                    if d.get("source", d.get("revision")) != rev:
                        raise ValueError(f"Cohort source mismatch: {path}")
                    by_file[path] = sorted(d["specimens"]) if "specimens" in d else [d["slug"]]
                covered = {slug for values in by_file.values() for slug in values}
                if not covered <= catalog or len(catalog) != 87:
                    raise ValueError("Unexpected baseline catalog or unknown specimen")
                row.update(evidence="partial-merged-receipt", cpuSpecimensByArtifact=by_file,
                           withoutMergedCpuSample=sorted(catalog - covered),
                           limitation="CPU samples differ by cohort; visual boards not run here.")
        elif number == 17:
            public = read("README.md").decode()
            rev = re.search(r"Frozen revision: `([0-9a-f]{40})`", public)[1]
            archive = re.search(r"archive SHA-256 is `([0-9a-f]{64})`", public)[1]
            row.update(privateArchiveDigestAsReported=archive,
                       limitation="Public audit receipt only; private bytes not revalidated. No redistribution clearance.")
        elif number == 18:
            receipt = json.loads(read("run-manifest.json"))
            rev = receipt["revision"]
            if hashes.get("cpu-baseline.json") != receipt["captureSHA256"]:
                raise ValueError("BAS-005 capture digest mismatch")
            for source, digest in receipt["sourceSHA256"].items():
                if hashlib.sha256(git("show", f"{rev}:{source}")).hexdigest() != digest:
                    raise ValueError(f"BAS-005 source hash mismatch: {source}")
            for run in receipt["results"]:
                if run["stdout"] not in hashes or run["stderr"] not in hashes:
                    raise ValueError("BAS-005 missing output")
            row.update(evidence="partial-merged-receipt", recordedRuns=receipt["results"],
                       unavailable=receipt["unavailable"],
                       limitation="Alternate loader evidence does not satisfy the failed preferred CLI.")

            if "hosted/SHA256SUMS" in hashes:
                row.update(evidence="merged-receipt", hostedCommands=hosted_commands(read, hashes),
                           limitation="Hosted original commands passed; historical failures preserved. CPU only, no browser/GPU/physical phone claim.")

        if rev != SOURCE:
            raise ValueError(f"Unexpected captured revision: {root}")
        row["captureSource"] = rev
    return dict(snapshotMainCommit=snapshot, children=children,
                specialistLanes={"GPU": "not-run", "Playwright": "not-run"})


def validate(index):
    if index != build():
        raise ValueError("Index differs from the pinned child evidence")


if __name__ == "__main__":
    if sys.argv[1:] == ["--emit"]:
        print(json.dumps(build(), indent=2))
    elif not sys.argv[1:]:
        validate(json.loads((HERE / "baseline-index.json").read_text()))
        print("Historical index verified (not a milestone verdict).")
    else:
        raise SystemExit("Usage: python index.py [--emit]")

