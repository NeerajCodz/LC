import test from "node:test";
import assert from "node:assert/strict";
import {
  anchoredHeadCluster,
  specimenClusterPoint,
  hashString,
  seededRandom,
  verifySource,
  frozenBytes,
} from "./frozen-oracle.mjs";
import { prior } from "./fixtures.mjs";
const close = (a, b) => {
  assert.equal(a.length, b.length);
  a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < 1e-12, `${n} != ${b[i]}`));
};
test("frozen source verifier accepts only exact original bytes", () => {
  const b = frozenBytes("lib/three/noise.ts");
  verifySource("lib/three/noise.ts", b);
  assert.throws(
    () =>
      verifySource("lib/three/noise.ts", Buffer.concat([b, Buffer.from(" ")])),
    /source digest drift/,
  );
});
test("actual frozen identity head cluster preserves source-unit points", () => {
  const c = anchoredHeadCluster(0);
  close(specimenClusterPoint(c, [0.02, 0.01, 0]), [0.02, 0.01, 0]);
});
test("existing synthetic axis/head example remains 0.10m plus local offsets", () => {
  const c = { position: [0, 0.1, 0], rotation: [0, 0, 0], scale: 1, nod: 0 };
  const p = specimenClusterPoint(c, [0.02, 0.01, 0]);
  close(p, [0.02, 0.11, 0]);
  close([p[0], p[1] - 0.1, p[2]], [0.02, 0.01, 0]);
});
test("actual anchored rotation and scale preserve insertion and match analytic coordinates", () => {
  const c = anchoredHeadCluster(Math.PI / 2, 0.1, 2, 0);
  close(c.position, [0, 0.2, -0.2]);
  close(specimenClusterPoint(c, [0, 0.1, 0]), [0, 0.2, 0]);
  const p = specimenClusterPoint(c, [0.02, 0.01, 0.03]);
  close(p, [0.04, 0.14, -0.18]);
  close([p[0] / 2, (p[2] + 0.2) / 2, -(p[1] - 0.2) / 2], [0.02, 0.01, 0.03]);
});
test("explicit nonidentity Z rotation/translation/scale is not silently recentered", () => {
  close(
    specimenClusterPoint(
      {
        position: [1, 2, 3],
        rotation: [0, 0, Math.PI / 2],
        scale: 0.5,
        nod: 0,
      },
      [2, 4, 6],
    ),
    [-1, 3, 6],
  );
});
for (const v of prior.vectors)
  test(`actual frozen UTF16 hash and Mulberry32 replay ${JSON.stringify(v.input)}`, () => {
    assert.equal(hashString(v.input), v.seed);
    const rng = seededRandom(v.seed);
    assert.deepEqual(
      [rng(), rng(), rng()].map((x) => x * 4294967296),
      v.uint32,
    );
  });
test("changed raw seed changes draws, same raw seed replays without hidden prefix", () => {
  const draw = (s) => {
    const r = seededRandom(hashString(s));
    return [r(), r(), r()];
  };
  assert.deepEqual(draw("petal"), draw("petal"));
  assert.notDeepEqual(draw("petal"), draw("lc/petal"));
});
