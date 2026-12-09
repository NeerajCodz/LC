"""Offline, read-only BAS-EPIC index of pinned first-parent main history."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = "tests/evidence/tickets/"
SNAPSHOT = "30f28927d382f2757eaba24c751f7f496eea6c5f"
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
        manifest = {}
        for line in read("SHA256SUMS").decode().splitlines():
            sha, name = line.split("  ", 1)
            name = name.removeprefix("./")
            if name in manifest or hashes.get(name) != sha:
                raise ValueError(f"Invalid digest: {root}{name}")
            manifest[name] = sha
        if set(manifest) != set(hashes) - {"SHA256SUMS"}:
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
        else:
            raise ValueError(f"New merged child needs explicit reconciliation: #{number}")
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

