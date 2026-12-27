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
  for (const result of reports) {
    const { uniform: a, adaptive: b } = result;
    assert.equal(a.budget.emitted, b.budget.emitted);
    assert.ok(b.budget.planPlusEmit > a.budget.planPlusEmit);
    assert.equal(a.budget.probes, b.budget.probes);
    assert.ok(a.budget.probes > 16000 * 4);
    for (const m of [a, b]) {
      assert.deepEqual(
        m.scores.map((s) => s.t),
        stages,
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
});
