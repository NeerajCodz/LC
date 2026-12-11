"""Replay the merged BAS-005 state sampler on five frozen production inputs."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
REV = "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5"
HELPER = "tests/evidence/tickets/BAS-005/checkpoints.ts"
FIXTURES = {
    "bat-flower": ("BAT_FLOWER_MODEL", "batFlowerGeometry"),
    "gloriosa": ("GLORIOSA_MODEL", "gloriosaGeometry"),
    "jade-vine": ("JADE_VINE_MODEL", "jadeVineGeometry"),
    "kangaroo-paw": ("KANGAROO_PAW_MODEL", "kangarooPawGeometry"),
    "nigella": ("NIGELLA_MODEL", "nigellaGeometry"),
}


def replay(root, helper):
    def git(*cmd):
        return subprocess.check_output(["git", *cmd], cwd=root)
    if git("rev-parse", "HEAD").decode().strip() != REV or git("status", "--porcelain", "--untracked-files=no"):
        raise ValueError("requires a clean tracked checkout of the frozen revision")
    source = helper.read_bytes()
    if hashlib.sha256(source).hexdigest() != "7018cf37211033fa38585e0577e7cf60c9ecbaff590b92622a4ab0665b0fb3c8":
        raise ValueError("unexpected BAS-005 sampler")
    code = source.decode()

    def replace(old, new):
        nonlocal code
        if code.count(old) != 1:
            raise ValueError("sampler adapter mismatch: " + old)
        code = code.replace(old, new)

    # Place the transient runner at the frozen root so every import resolves there.
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        out = Path(tmp)
        imports, paths, rows = [], {}, []
        for slug, (symbol, module) in FIXTURES.items():
            paths[slug] = f"components/flowers/{slug}/{module}.ts"
            imports.append(f'import {{ {symbol} }} from "../{paths[slug]}";')
            rows.append(f'{{ slug: "{slug}", model: {symbol} }}')
        replace('import { FIVE_FLORAL_MODELS } from "../../../five-floral-forms-models";',
                "\n".join(imports) + "\nconst FIVE_FLORAL_MODELS = [" + ",".join(rows) + "];")
        replace('"../../../../lib/three/petalDynamics"', '"../lib/three/petalDynamics"')
        replace('"../../../../lib/three/specimenModel"', '"../lib/three/specimenModel"')
        replace('"tests/evidence/tickets/BAS-005/equivalence"', json.dumps(str(out)))
        replace('`components/flowers/${slug}/${slug}Geometry.ts`', '(' + json.dumps(paths) + ')[slug]')
        replace('"tests/five-floral-forms-models.ts", ', '')
        runner = out / "replay.ts"
        runner.write_text(code)
        subprocess.run(["node", "--import", "tsx", str(runner)], cwd=root, check=True)
        result = [json.loads((out / f"{slug}-{tier}.json").read_text())
                  for slug in FIXTURES for tier in ("desktop", "constrained")]
        for row in result:
            checkpoints = row["checkpoints"]
            if [c["completedSteps"] for c in checkpoints] != [0, 1, 30, 60, 90]:
                raise ValueError("checkpoint sequence changed")
            if len({c["positionsSHA256"] for c in checkpoints}) < 3:
                raise ValueError("no sustained motion: " + row["slug"])
        return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("frozen", type=Path)
    p.add_argument("helper", type=Path)
    p.add_argument("--record", action="store_true")
    a = p.parse_args()
    output = json.dumps(replay(a.frozen.resolve(), a.helper.resolve()), indent=2) + "\n"
    receipt = HERE / "checkpoints.json"
    if a.record:
        receipt.write_text(output)
    elif receipt.read_text() != output:
        raise SystemExit("FAIL: state differs from recorded baseline")
    print("PASS: 10 solver runs; 50 state checkpoints")
