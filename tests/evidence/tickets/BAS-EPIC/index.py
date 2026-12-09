"""Offline, read-only BAS-EPIC index of pinned first-parent main history."""
import hashlib
import json
import re
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = "tests/evidence/tickets/"
SNAPSHOT = "afd5924a0e5b44490845f89ffa264cd8c23da8ce"
SOURCE = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5"


def git(*args):
    return subprocess.check_output(["git", *args], cwd=HERE.parents[3])


def build():
    children = []
    for number in range(14, 19):
        root = ROOT + f"BAS-{number-13:03d}/"
        row = dict(issue=number, root=root, evidence="missing-at-snapshot")
        children.append(row)
        names = git("ls-tree", "-r", "--name-only", SNAPSHOT, "--", root).decode().splitlines()
        if not names:
            continue
        commit = git("log", "-1", "--first-parent", "--format=%H", SNAPSHOT, "--", root).decode().strip()

        def read(name):
            return git("show", f"{commit}:{root}{name}")

        hashes = {n[len(root):]: hashlib.sha256(read(n[len(root):])).hexdigest() for n in names}
        for checksum in (n for n in hashes if Path(n).name == "SHA256SUMS"):
            manifest = {}
            for line in read(checksum).decode().splitlines():
                sha, entry = line.split("  ", 1)
                name = str(Path(checksum).parent / entry.removeprefix("./"))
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

        if rev != SOURCE:
            raise ValueError(f"Unexpected captured revision: {root}")
        row["captureSource"] = rev
    return dict(snapshotMainCommit=SNAPSHOT, children=children,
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

