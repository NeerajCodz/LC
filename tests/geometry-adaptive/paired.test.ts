import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { cpus, endianness, release } from "node:os";
import nodeTest from "node:test";
import {
  fixtures,
  holdout,
  checkPin,
  checkRoseMid,
  pins,
  roseMid,
  sha,
  stages,
} from "./source";
import { makeGrid, checkGrid, emit, verifyStage, type Grid } from "./grid";
import { compare, interpolate, normal, projection, protocol } from "./measure";
import { reviewSamples } from "./review-samples";

const reportRequested = process.argv.includes("--geo006-report", 2);
const reviewRequested = process.argv.includes("--geo006-review-svg", 2);
assert.ok(
  !(reportRequested && reviewRequested),
  "choose either the GEO-006 JSON report or the review SVG",
);

function test(name: string, check: () => void) {
  if (reportRequested || reviewRequested) check();
  else nodeTest(name, check);
}

function packageVersion(name: string) {
  const manifest = findPackageJSON(name, import.meta.url);
  assert.ok(manifest, "missing package manifest: " + name);
  const metadata: unknown = JSON.parse(readFileSync(manifest, "utf8"));
  assert.ok(
    metadata &&
      typeof metadata === "object" &&
      "version" in metadata &&
      typeof metadata.version === "string",
    "missing package version: " + name,
  );
  return metadata.version;
}

function reportContext() {
  const evaluatorFiles = [
    "source.ts",
    "pinned-git.ts",
    "grid.ts",
    "measure.ts",
    "paired.test.ts",
    "review-samples.ts",
  ];
  return {
    schema: "GEO-006/paired-cpu/v2",
    run: {
      recordedAtUtc: new Date().toISOString(),
      entry: "tests/geometry-adaptive/paired.test.ts",
      nodeOptions: process.execArgv,
      args: process.argv.slice(2),
      node: process.version,
      typescript: packageVersion("typescript"),
      tsx: packageVersion("tsx"),
      three: packageVersion("three"),
      platform: process.platform,
      release: release(),
      architecture: process.arch,
      endianness: endianness(),
      cpu: cpus()[0]?.model ?? null,
    },
    inputs: {
      baselineCommit: "d0d365e56b837539a27552d880d9fbaa3a5e09e8",
      roseLayoutCommit: "80ebe6ab172f152fc0486e2028834d9051b38ac1",
      pinnedSources: Object.fromEntries(
        Object.entries(pins).map(([name, [path, sha256]]) => [
          name,
          { path, sha256 },
        ]),
      ),
      evaluatorSha256: Object.fromEntries(
        evaluatorFiles.map((path) => [
          path,
          sha(readFileSync(new URL(path, import.meta.url))),
        ]),
      ),
      fixtures: {
        "rose/layer0/petal0/seed1234": {
          family: "radial",
          seed: 1234,
          source:
            "low-quality legacy shell, layer 0/petal 0 placement and continuous stage callback from pinned #609",
          locked: {
            "u=0,1": "petal side margins",
            "u=0.5": "semantic petal centerline, not a verified vein",
            "v=0,1": "root and tip-end rows",
          },
          pressure: "not-run: no pressure evaluator in the experiment input",
        },
        "borage/cluster1/surface1/lobe0": {
          family: "dedicated",
          seed: null,
          source:
            "deterministic BORAGE_MODEL surface 1; lobe index 0 of cluster 1",
          locked: {
            "u=0,1": "lobe side margins",
            "u=0.5": "authored midrib",
            "v=0,1": "root and tip-end rows",
            "v=0.25,0.35": "shoulder and acumen-profile stations",
          },
          pressure: "not-run: selected surface has no pressure callback",
        },
        "borage/cluster1/surface0/tube": {
          family: "dedicated",
          seed: null,
          source: "deterministic BORAGE_MODEL surface 0 of cluster 1",
          locked: {
            "u=0": "physical periodic seam; u=1 is evaluated for closure only",
            "u=0,0.2,0.4,0.6,0.8":
              "five lobe-facing angular stations; not an attachment fit check",
            "v=0,1": "basal and mouth boundary rings",
          },
          pressure: "not-run: selected surface has no pressure callback",
        },
      },
    },
    protocol,
    checks: {
      sampledStages: {
        closed: 0,
        partial: 0.5,
        open: 1,
        unseenPartial: holdout,
      },
      stageCorrespondence:
        "Per sampler, digest binds fixture ID, UV axes, UV64, UV32 and indices at every sampled stage; position hashes are native-endian Float32 bytes.",
      analyticSeamLimit: {
        fixture: "borage/cluster1/surface0/tube",
        xyz: 1e-15,
        rationale:
          "Allows trigonometric roundoff at 0 versus 2π, not a geometric crack.",
      },
      conformingBorders:
        "One shared tensor lattice per fixture, canonical triangle indices and opposite edge incidence; no independent patch or organ joins evaluated.",
      landmarkCoverage:
        "Locked node error is separate from line-probe error. Teeth, additional veins, pressure zones and fit to a carrier/adjacent lobe are not tested.",
      holdout:
        "Direct 5/16 sample scored independently; compare its vertices with the 0/.5 key blend. The tube's source is linear in stage, unlike the two petal inputs.",
    },
    comparisons: {
      equalOutput: {
        status: "measured",
        basis: "paired meshes emit the same vertex/triangle counts",
      },
      equalBudget: {
        status: "measured",
        basis:
          "shared adaptive plan+emit cap; per-fixture residual distinguishes shared budget from exact observed work",
      },
      higherDetail: {
        status: "not-run",
        reason: "no additional-detail comparison or work justification",
      },
      workBasis:
        "planPlusEmit; see per-fixture budgets plus common frame, validation and oracle costs",
      recommendation:
        "See per-fixture eligibility. A shared cap alone does not justify adoption or extra work.",
    },
    scale: {
      source:
        "Retain the authored representation independently of derivative tessellation.",
      wholePlantLeafStem: "not-run: no habit, leaf or stem comparison",
      inflorescenceCluster:
        "not-run: not an assembly, cluster or organ-count comparison",
      organ:
        "Measured geometric contour/fold approximation of one petal, one corolla lobe and one fused tube midsurface only.",
      fineFeatures:
        "Only named landmarks in these fixtures; no added subdivision, synthetic microstructure or textures.",
      subpixel: "not-run: no optical, subpixel or rendered image claim",
    },
    visualReview: {
      status: "not-run",
      reason: "This automated receipt does not record manual observations.",
      diagnosticArgument: "--geo006-review-svg",
    },
    notRun: [
      "topology-changing growth: separate representation, outside standard morphs",
      "independent LOD and stable identity across LOD transitions",
      "sealed shell thickness, lumen clearance and inter-organ attachment fit",
      "visual review, renderer runtime, optimization, production export and import validation",
    ],
  };
}

test("the authored first-cast grids, pre-thickness doubles and continuous-stage inputs are real", () => {
  assert.equal(checkRoseMid(roseMid), 609);
  // A plausible mesh reconstruction is not an exact pre-thickness oracle.
  assert.throws(
    () =>
      checkRoseMid((u, v) => {
        const pair = roseMid(u, v);
        pair.folded[1] = Math.fround(pair.folded[1]);
        return pair;
      }),
    /folded/,
  );
  assert.throws(
    () => checkPin("geometry", Buffer.from("different source")),
    /source/,
  );
  for (const surface of fixtures) {
    const point = (t: number) => surface.sample(0.37, 0.61, t);
    const p = point(holdout),
      zero = point(0),
      half = point(0.5);
    const distance = Math.hypot(
      ...p.map((x, k) => x - (zero[k] + 0.625 * (half[k] - zero[k]))),
    );
    if (surface.periodic) assert.ok(distance < 1e-15);
    else
      assert.ok(
        distance > 1e-4,
        "held-out stage cannot be supplied by key lerp",
      );
  }
});

test("stage-stable tensor grids keep semantic UV and equal output, with all extra scouting counted", () => {
  for (const [i, s] of fixtures.entries()) {
    const u = makeGrid(s, false),
      a = makeGrid(s, true);
    assert.deepEqual(a, makeGrid(s, true));
    assert.equal(u.scoutCalls, 0);
    assert.equal(a.scoutCalls, [825, 585, 372][i]);
    for (const g of [u, a]) {
      const topology = checkGrid(s, g);
      assert.equal(g.uv.length, [609, 273, 340][i]);
      assert.equal(g.indices.length / 3, [1120, 480, 640][i]);
      for (const t of stages) verifyStage(s, g, topology, emit(s, g, t), t);
    }
  }
});

test("reject identity, UV, wrap, floor, landmark, border and morph drift before scoring", () => {
  const [r, l, b] = fixtures;
  function reject(s: typeof r, mutate: (grid: Grid) => void, msg: RegExp) {
    const g = makeGrid(s, true);
    mutate(g);
    assert.throws(() => checkGrid(s, g), msg);
  }
  reject(
    l,
    (g) => {
      g.id = r.id;
    },
    /identity/,
  );
  reject(
    l,
    (g) => {
      g.v[g.v.indexOf(0.35)] += 0.00001;
    },
    /landmark/,
  );
  reject(
    r,
    (g) => {
      g.v.pop();
    },
    /floor/,
  );
  reject(
    b,
    (g) => {
      g.indices[19 * 6 + 1] = 2;
    },
    /incidence|wrap/,
  );
  reject(
    r,
    (g) => {
      g.uv[21 + 11][1] += 0.00001;
    },
    /UV/,
  );
  reject(
    l,
    (g) => {
      g.uv32[5] = 0.1;
    },
    /UV/,
  );
  reject(
    l,
    (g) => {
      g.indices[3] = 14;
    },
    /incidence|winding/,
  );
  reject(
    b,
    (g) => {
      g.u[4] += 0.00001;
    },
    /landmark/,
  );
  const g = makeGrid(r, false),
    topology = checkGrid(r, g);
  for (const mutation of ["length", "id", "stage", "position", "mesh"]) {
    const stage = emit(r, g, 0.5);
    if (mutation === "length") stage.xyz.pop();
    if (mutation === "id") stage.id = l.id;
    if (mutation === "stage") stage.t = holdout;
    if (mutation === "position") stage.xyz[0][0] += 0.01;
    if (mutation === "mesh") stage.topology = "changed";
    assert.throws(() => verifyStage(r, g, topology, stage, 0.5), /stage|cast/);
  }
});

test("an authored periodic crack fails even when every stored vertex is unchanged", () => {
  const tube = fixtures[2],
    g = makeGrid(tube, false);
  const cracked = {
    ...tube,
    sample(u: number, v: number, t: number) {
      const p = tube.sample(u, v, t);
      if (u === 1) p[0] += 0.0001;
      return p;
    },
  };
  assert.throws(
    () => verifyStage(cracked, g, checkGrid(tube, g), emit(tube, g, 0.5), 0.5),
    /periodic source crack/,
  );
});

test("mesh interpolation returns every authored knot and wraps the physical seam", () => {
  for (const s of fixtures)
    for (const mode of [false, true]) {
      const g = makeGrid(s, mode),
        stage = emit(s, g, 0.5);
      for (const [k, [u, v]] of g.uv.entries()) {
        const actual = interpolate(g, stage, u, v);
        assert.deepEqual(actual.point, stage.xyz[k]);
        if (s.periodic && u === 0)
          assert.deepEqual(interpolate(g, stage, 1, v).point, actual.point);
        assert.ok(actual.normal.every(Number.isFinite));
      }
      const N = normal(s, 0, 0.25, 0.5);
      assert.ok(N && Math.abs(Math.hypot(...N) - 1) < 1e-12);
    }
  assert.deepEqual(projection([3, 4, 0], 2), [10, 8]);
});

test("same-source CPU comparison reports every stage, holds back 5/16, and counts adaptation", () => {
  const reports = fixtures.map(compare);
  for (const [i, result] of reports.entries()) {
    const { uniform: a, adaptive: b, equalBudget } = result;
    const { uniform: c } = equalBudget;
    const fixture = fixtures[i];
    assert.deepEqual(
      [
        equalBudget.cap,
        equalBudget.maxRows,
        equalBudget.uniformRows,
        c.budget.planPlusEmit,
        equalBudget.unused,
      ],
      [
        [3261, 37, 37, 3192, 69],
        [1677, 31, 20, 1092, 585],
        [1732, 20, 20, 1680, 52],
      ][i],
    );
    assert.equal(equalBudget.exactWorkMatch, false);
    assert.equal(equalBudget.reusesOriginal, i === 1);
    assert.ok(fixture.fixedV.every((v) => c.v.includes(v)));
    assert.ok(fixture.fixedU.every((u) => c.u.includes(u)));
    assert.deepEqual(
      c.v,
      c.v.map((_, row) => row / equalBudget.uniformRows),
    );
    assert.equal(c.budget.planning, 0);
    assert.equal(c.budget.probes, b.budget.probes);
    assert.equal(a.budget.emitted, b.budget.emitted);
    assert.ok(b.budget.planPlusEmit > a.budget.planPlusEmit);
    assert.equal(a.budget.probes, b.budget.probes);
    assert.ok(a.budget.probes > 16000 * 4);
    for (const m of [a, b, c]) {
      assert.deepEqual(
        m.checks.map((check) => check.t),
        stages,
      );
      assert.ok(
        m.checks.every(
          (check) =>
            check.id === result.id && check.topology === m.topology.digest,
        ),
      );
      assert.deepEqual(
        m.scores.map((s) => s.t),
        stages,
      );
      assert.deepEqual(
        m.scores.map((score) => score.xyz.n),
        a.scores.map((score) => score.xyz.n),
      );
      for (const score of m.scores) {
        assert.equal(score.xyz.n, score.degrees.n + score.singular);
        assert.ok(
          score.xyz.min >= 0 &&
            score.xyz.max > 0 &&
            score.xyz.rms <= score.xyz.max,
        );
        assert.ok(
          score.xy.max > 0 && score.zy.max > 0 && score.degrees.max <= 180,
        );
      }
      assert.equal(m.morph.n, m.budget.emitted / 4);
      assert.ok(m.morph.max > 0);
    }
    assert.equal(result.verdict, "retain uniform");
  }
  assert.equal(protocol.holdout, holdout);
  if (reportRequested)
    process.stdout.write(
      JSON.stringify({ ...reportContext(), results: reports }) + "\n",
    );
  else if (reviewRequested) process.stdout.write(reviewSamples(reports));
});
