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
SNAPSHOT = "5334a3d40f11d7391186a3b6de82b4c2f92ddcbe"
FINAL_CAPTURE = "final-capture/manifest.json"
VISUAL_ADDENDUM = "visual-addendum/manifest.json"
FINAL_CAPTURE_COMMIT = "6f625d0b9738a8942c8a171ff188c22839996bbd"
SOURCE = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5"
REPO_URL = "https://github.com/NeerajCodz/LC"
SPECIALIST_TICKETS = {
    "GPU": (("GPU-G0", 100), (("GPU-001", 84), ("GPU-002", 85), ("GPU-003", 86))),
    "Playwright": (("PW-G0", 138), (("PW-001", 119), ("PW-002", 120), ("PW-003", 121))),
}
AUDIT_SUMMARY_SHA256 = "8dd51d7a7ac76ef71994e32990d92daacb2b597ad91ba6be2f2fd3da893cabe6"
CPU_WORKLOAD_README_SHA256 = "02d3ed41dd116942f363307661990f2fcd583d63068c84212f71b23d80c0d802"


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


def hosted_cpu_suite(read, hashes, suite):
    """Index the BAS-003 frozen root-suite receipt, not the BAS-005 solver commands."""
    directory = "final-capture/hosted/"
    artifacts = {name: directory + name for name in
                 ("run.json", "source.SHA256SUMS", "source-integrity.log", "bootstrap.log",
                  "bootstrap.exit", "install.log", "install.exit", "test.stdout", "test.stderr",
                  "test.exit", "test.start", "test.end", "SHA256SUMS")}
    require(all(path in hashes for path in artifacts.values()), "Missing hosted CPU artifact")
    require(suite["directory"] == "hosted" and suite["sourceCommit"] == SOURCE
            and suite["command"] == "pnpm test" and suite["pullRequest"] == 596
            and suite["runURL"] == "https://github.com/NeerajCodz/LC/actions/runs/48424882607"
            and suite["attempt"] == 1 and suite["job"] == 148735687681,
            "Wrong hosted CPU run identity")
    run = json.loads(read(artifacts["run.json"]))
    require(run["sourceCommit"] == SOURCE and run["command"] == suite["command"]
            and run["packageScript"] == "tsx --test tests/*.test.ts"
            and run["runURL"] == suite["runURL"] and run["runAttempt"] == str(suite["attempt"])
            and run["workflowHead"] == suite["workflowHead"], "Wrong hosted CPU run definition")
    test_files = git("ls-tree", "-r", "--name-only", SOURCE, "--", "tests/").decode().splitlines()
    frozen_test_files = sorted(p for p in test_files if re.fullmatch(r"tests/[^/]+\.test\.ts", p))
    require(run["testFiles"] == frozen_test_files and len(frozen_test_files) == suite["testFiles"] == 134,
            "Wrong hosted CPU test file set")
    for name in ("bootstrap.exit", "install.exit", "test.exit"):
        require(read(artifacts[name]).strip() == b"0", "Nonzero hosted CPU exit")
    require(suite["exit"] == 0 and not read(artifacts["test.stderr"]), "Wrong hosted CPU exit/stderr")
    stdout = read(artifacts["test.stdout"])
    require(hashlib.sha256(stdout).hexdigest() == suite["stdoutSHA256"] == hashes[artifacts["test.stdout"]],
            "Wrong hosted CPU stdout digest")
    expected = {"tests": 906, "pass": 906, "fail": 0, "cancelled": 0, "skipped": 0, "todo": 0}
    totals = re.findall(r"^ℹ (tests|pass|fail|cancelled|skipped|todo) ([0-9]+)$", stdout.decode(), re.M)
    require(len(totals) == len(expected) and {k: int(v) for k, v in totals} == expected
            and all(suite[k] == v for k, v in expected.items()), "Wrong hosted CPU test totals")
    require(read(artifacts["test.start"]).decode().strip() == suite["startedAtUTC"]
            and read(artifacts["test.end"]).decode().strip() == suite["endedAtUTC"],
            "Wrong hosted CPU timestamps")
    fields = ("sourceCommit", "workflowHead", "workflowMerge", "pullRequest", "runURL", "attempt",
              "job", "artifact", "command", "testFiles", *expected, "exit", "stdoutSHA256", "scope")
    return {**{key: suite[key] for key in fields}, "artifacts": artifacts}


def display_image(read, hashes, manifest_path, image, outcome):
    path = artifact_path(manifest_path, image["path"])
    require(posixpath.dirname(path) == posixpath.dirname(manifest_path) + "/images"
            and path.endswith(".png") and hashes.get(path) == image["sha256"],
            "Wrong display image path or digest")
    content = read(path)
    require(hashlib.sha256(content).hexdigest() == image["sha256"]
            and content.startswith(b"\x89PNG\r\n\x1a\n") and content[12:16] == b"IHDR"
            and len(content) == image["bytes"]
            and image["pixels"] == [int.from_bytes(content[16:20], "big"),
                                    int.from_bytes(content[20:24], "big")] == [1920, 1100]
            and image["retouched"] is False, "Wrong display image bytes, size or claim")
    return dict(id=image["id"], slug=image["slug"], path=path, outcome=outcome, pixels=image["pixels"])


def final_capture(read, hashes, catalog):
    base = json.loads(read(FINAL_CAPTURE))
    require(base["schemaVersion"] == 1 and base["frozenSource"] == SOURCE
            and set(base["catalog"]) == catalog, "Wrong final-capture source or catalog")
    existing = artifact_path(FINAL_CAPTURE, base["existingEvidence"]["path"])
    require(existing == "final-capture/existing-evidence.json"
            and hashes.get(existing) == base["existingEvidence"]["sha256"],
            "Wrong final-capture CPU pointer")
    cpu = json.loads(read(existing))
    require(cpu["frozenSource"] == SOURCE and set(cpu["catalog"]) == catalog,
            "Wrong final-capture CPU catalog")
    require(bool(base["sourceDefinitions"]), "Missing final-capture source hashes")
    for path, digest in base["sourceDefinitions"].items():
        require(hashlib.sha256(git("show", f"{SOURCE}:{path}")).hexdigest() == digest,
                "Wrong final-capture fixture digest")
    labels = [view["label"] for view in base["views"]]
    require(len(set(labels)) == len(labels) == 7, "Wrong final-capture panel list")
    attempts = []
    for image in base["images"]:
        require(image["sourceRevision"] == SOURCE and image["fixture"] == "/dev/inspection/"
                and image["displayOnly"] is True and image["visibleCoverage"] == labels,
                "Wrong final-capture source or panel coverage")
        attempts.append(display_image(read, hashes, FINAL_CAPTURE, image, "captured-partial"))
    by_slug = {r["slug"]: r["id"] for r in attempts}
    require(len(attempts) == 2 and set(by_slug) == {"borage", "rose"}, "Wrong final-capture pilots")
    for slug, row in base["catalog"].items():
        display = row["display"]
        expected = ("captured-partial", [by_slug[slug]]) if slug in by_slug else ("unattempted", [])
        require((display["status"], display["imageIds"]) == expected
                and row["cpuPointer"] == "/catalog/" + slug
                and display["omissionCodes"] and set(display["omissionCodes"]) <= set(base["omissions"]),
                "Wrong final-capture coverage, pointer or omission")
    claims = base["claims"]
    require(claims["normalLaneDisplayReceipts"] == 2
            and all(v is False for k, v in claims.items() if k != "normalLaneDisplayReceipts"),
            "Unsupported final-capture claim")
    return attempts, labels, hosted_cpu_suite(read, hashes, base["hostedSuite"])


def visual_addendum(read, hashes, labels, catalog, base_rendered):
    addendum = json.loads(read(VISUAL_ADDENDUM))
    base = addendum["base"]
    require(addendum["schemaVersion"] == 1 and base["pullRequest"] == 600
            and base["mergeCommit"] == FINAL_CAPTURE_COMMIT and base["immutable"] is True
            and artifact_path(VISUAL_ADDENDUM, base["manifest"]) == FINAL_CAPTURE
            and hashes[FINAL_CAPTURE] == base["sha256"]
            and git("show", f"{FINAL_CAPTURE_COMMIT}:{ROOT}BAS-003/{FINAL_CAPTURE}") == read(FINAL_CAPTURE),
            "Wrong visual-addendum pilot provenance")
    source = addendum["sourceProvenance"]
    require(source["reportedFrozenRevision"] == SOURCE and source["laterHeadCheck"]["revision"] == SOURCE
            and source["laterHeadCheck"]["attestsAtCaptureCleanWorktree"] is False
            and addendum["settings"]["observedInPixels"]["panelLabels"] == labels,
            "Wrong visual-addendum source or panel provenance")
    attempts = []
    for image in addendum["images"]:
        outcome = image["outcome"]
        require(outcome in ("rendered-board", "partial-framing", "attempted-blank")
                and image["slug"] in catalog - base_rendered
                and image["visibleRenderedPanels"] == ([] if outcome == "attempted-blank" else labels),
                "Wrong visual-addendum outcome or panel coverage")
        attempts.append(display_image(read, hashes, VISUAL_ADDENDUM, image, outcome))
    require(attempts, "Missing visual-addendum attempts")
    rendered = {r["slug"] for r in attempts if r["outcome"] == "rendered-board"}
    attempted = {r["slug"] for r in attempts}
    blank_only = attempted - rendered
    require(blank_only <= {r["slug"] for r in attempts if r["outcome"] == "attempted-blank"}
            and not blank_only & {r["slug"] for r in attempts if r["outcome"] == "partial-framing"},
            "Nonblank visual attempt cannot be blank-only")
    unattempted = catalog - base_rendered - attempted
    coverage = addendum["coverage"]
    require(coverage["existingRendered"] == sorted(base_rendered) and coverage["newRendered"] == sorted(rendered)
            and coverage["attemptedBlankOnly"] == sorted(blank_only)
            and coverage["counts"] == dict(totalCatalog=len(catalog), renderedDistinct=len(base_rendered | rendered),
                                           attemptedBlankOnly=len(blank_only), unattempted=len(unattempted)),
            "Wrong visual-addendum coverage counts")
    retry = addendum["laterHoyaRetry"]
    require("hoya" in blank_only and retry["kind"] == "operator-report-only" and retry["newImage"] is None
            and retry["newSpeciesCounted"] == 0 and retry["causeVerified"] is False,
            "Unsupported visual-addendum retry claim")
    require(addendum["omissions"] and all(v is False for v in addendum["claims"].values()),
            "Missing omissions or unsupported visual-addendum claim")
    return attempts, rendered, blank_only, retry


def visual_receipts(read, hashes, catalog):
    attempts, labels, hosted = final_capture(read, hashes, catalog)
    rendered = {r["slug"] for r in attempts}
    manifests = [FINAL_CAPTURE]
    blank_only = set()
    retry = None
    if VISUAL_ADDENDUM in hashes:
        supplemental, new_rendered, blank_only, retry = visual_addendum(read, hashes, labels, catalog, rendered)
        rendered |= new_rendered
        attempts.extend(supplemental)
        manifests.append(VISUAL_ADDENDUM)
    pngs = {n for n in hashes if n.startswith(("final-capture/images/", "visual-addendum/images/"))
            and n.endswith(".png")}
    require(set(r["path"] for r in attempts) == pngs and len(pngs) == len(attempts)
            and len({r["id"] for r in attempts}) == len(attempts), "Duplicate or unreferenced display image")
    visual = dict(manifests=manifests, rendered=sorted(rendered), attemptedBlankOnly=sorted(blank_only),
                  unattempted=sorted(catalog - rendered - blank_only), imageAttempts=attempts)
    if retry is not None:
        visual["laterHoyaRetry"] = retry
    return visual, hosted


def issue_pointer(ticket, issue):
    return dict(id=ticket, issue=issue, url=f"{REPO_URL}/issues/{issue}")


def specialist_lanes(snapshot):
    lanes = {}
    for lane, (gate, owners) in SPECIALIST_TICKETS.items():
        roots = [f"tests/evidence/gates/{gate[0]}/", *(f"{ROOT}{ticket}/" for ticket, _ in owners)]
        # These are owner pointers, not receipts. Do not silently ignore new lane
        # artifacts if a later snapshot advances beyond this historical index.
        require(not git("ls-tree", "-r", "--name-only", snapshot, "--", *roots),
                f"Specialist evidence requires explicit reconciliation: {lane}")
        lanes[lane] = dict(owners=[issue_pointer(*owner) for owner in owners],
                           gate=issue_pointer(*gate), status="not-run",
                           statusScope="indexed evidence only")
    return lanes


def reviewed_readme_pointer(row, expected_sha256, fragment=""):
    require(row["artifactsSHA256"].get("README.md") == expected_sha256,
            f"Reviewed README pointer is stale: {row['root']}")
    return f"{REPO_URL}/blob/{row['evidenceMainCommit']}/{row['root']}README.md{fragment}"


def build(snapshot=None):
    snapshot = snapshot or SNAPSHOT
    lanes = specialist_lanes(snapshot)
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
                    runs[path].append(dict(command=record["command"], status=record["status"], exit=record["exit"], log=log))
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
            if FINAL_CAPTURE in hashes:
                require("historicalReconciliation" in row, "Visual receipts require a reconciled frozen catalog")
                visual, hosted = visual_receipts(read, hashes, catalog)
                row["coverageCounts"]["visual"] = len(visual["rendered"])
                row.update(visualCoverage=visual, hostedFrozenCpuSuite=hosted,
                           limitation="Partial static display receipts and separate scoped CPU results; no visual acceptance or milestone verdict.")
            else:
                require(VISUAL_ADDENDUM not in hashes, "Missing visual-addendum base receipt")
        elif number == 17:
            public = read("README.md").decode()
            rev = re.search(r"Frozen revision: `([0-9a-f]{40})`", public)[1]
            archive = re.search(r"archive SHA-256 is `([0-9a-f]{64})`", public)[1]
            row.update(privateArchiveDigestAsReported=archive,
                       publicAuditSummary=reviewed_readme_pointer(row, AUDIT_SUMMARY_SHA256),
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
                       workloadCoverage=reviewed_readme_pointer(row, CPU_WORKLOAD_README_SHA256, "#L13-L22"),
                       unavailable=receipt["unavailable"],
                       limitation="Alternate loader evidence does not satisfy the failed preferred CLI.")

            if "hosted/SHA256SUMS" in hashes:
                row.update(evidence="merged-receipt", hostedCommands=hosted_commands(read, hashes),
                           limitation="Hosted original commands passed; historical failures preserved. CPU only, no browser/GPU/physical phone claim.")

        if rev != SOURCE:
            raise ValueError(f"Unexpected captured revision: {root}")
        row["captureSource"] = rev
    return dict(snapshotMainCommit=snapshot, children=children,
                normalGate=issue_pointer("QA-M0", 147), specialistLanes=lanes)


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

