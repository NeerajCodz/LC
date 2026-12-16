import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { readBorageOriginalStatic } from "../../../species/src/borage/original-static-reader.mjs";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";
import { buildBorageFifthYoungAndroecium } from "../../src/borage/fifth-young-androecium/index.mjs";

const api =
  await import("../../src/borage/fifth-calyx-neutral-motion/index.mjs").catch(
    (e: unknown) => {
      if ((e as { code?: string }).code !== "ERR_MODULE_NOT_FOUND") throw e;
      return null;
    },
  );
const donor = buildBorageFifthYoungAndroecium();
const stamen = "borage-original/cluster/5/young-androecium/",
  pad = "borage-original/cluster/6/immature-staminal-pad/";
const stamenSlots = [91980, 92000, 92020, 92040, 92058].flatMap((i) => [
  i,
  i + 1,
  i + 2,
  i + 3,
]);
const ns = "borage-original/cluster/5/calyx";
type P = Float64Array | Float32Array;
type V = [number, number, number];
const datum: V = [0.53, -0.04, 0.09],
  norm: V = [0.3201120588343208, -0.880308161794383, 0.350122564350038],
  first: V = [0.1438703611927753, -0.32011205883432053, -0.936391792445402],
  R = 0.0085;
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const side = cross(norm, first);
const evaluate = (p: P, i: number, c: V) =>
  ((p[3 * i] - datum[0]) * c[0] +
    (p[3 * i + 1] - datum[1]) * c[1] +
    (p[3 * i + 2] - datum[2]) * c[2]) /
  R;
const rad = (p: P, i: number) =>
  Math.hypot(evaluate(p, i, first), evaluate(p, i, side));
const arrayHash = (a: P | Uint16Array) =>
  createHash("sha256")
    .update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))
    .digest("hex");
const keep = donor.youngBudFifth,
  moved = new Set(
    [...keep.outer.slice(11, 18), ...keep.inner.slice(0, 3)].flat(),
  );
const guides = [31, 40, 1, 11, 21].map((k) => keep.outer[17][k]);
const pins = new Set([...keep.outer[10], ...keep.inner[3]]);
const affected = donor.faceIds
  .map((_, i) => i)
  .filter((i) =>
    donor.index.subarray(3 * i, 3 * i + 3).some((v) => moved.has(v)),
  );
const landmarks = [25352, 25929, 19656, 21073, 1992];

function client() {
  assert.ok(api, "missing approved fifth neutral sample builder");
  return api;
}
function checkGeometry(p: P, t: number) {
  const start =
    p instanceof Float64Array ? donor.referencePosition : donor.position;
  let largest = 0,
    heightError = 0;
  for (let i = 0; i < donor.vertexIds.length; i++) {
    if (!moved.has(i)) {
      for (let j = 0; j < 3; j++)
        assert.ok(
          Object.is(p[3 * i + j], start[3 * i + j]),
          "held point changed: " + donor.vertexIds[i],
        );
      continue;
    }
    const delta = rad(p, i) - rad(start, i);
    assert.ok(
      delta >= -0.000013 && delta <= 0.048 * t + 0.000013,
      "invalid radial action at " + i,
    );
    largest = Math.max(largest, delta);
    heightError = Math.max(
      heightError,
      Math.abs(evaluate(p, i, norm) - evaluate(start, i, norm)),
    );
  }
  assert.ok(heightError < 0.000013);
  assert.ok(
    t === 0 ? largest === 0 : largest > 0.042 * t,
    "authored flare missing",
  );
  const gains = guides.map((i) => rad(p, i) - rad(start, i));
  if (t === 1) {
    assert.ok(gains.every((x) => x > 0.032 && x < 0.05));
    assert.ok(Math.max(...gains) - Math.min(...gains) > 0.01);
    assert.ok(
      new Set(guides.map((i) => evaluate(p, i, norm).toFixed(5))).size === 5,
    );
  }
  return { largest, heightError, gains };
}
test("pins exact accepted real-calyx mesh, admits only the literal distal stable rows and two stationary collars", () => {
  const source = client().prepareBorageFifthCalyxNeutralSamples(donor);
  assert.equal(donor.vertexIds.length, 46992);
  assert.equal(donor.faceIds.length, 93980);
  assert.equal(
    arrayHash(donor.index),
    "d1b498c592e1f047d25e097b49cfaf0ba9a5aef243a181bc6598a2c25d1a66d0",
  );
  assert.equal(
    arrayHash(donor.referencePosition),
    "548171abf8fcaebca650c192d3e952e81a0cfc3b22ad01f2bdc4b3d01ccaf92f",
  );
  assert.equal(
    arrayHash(donor.position),
    "f14a64b624831934719031e28196cfa9d45f9fd980e84ea5d4bb3f96554c85d8",
  );
  assert.equal(moved.size, 480);
  assert.equal(pins.size, 96);
  assert.equal(affected.length, 1056);
  const found = new Set<number>();
  for (const i of affected) {
    assert.equal(donor.faceOwners[i], ns);
    for (const v of donor.index.subarray(3 * i, 3 * i + 3))
      if (!moved.has(v)) found.add(v);
  }
  assert.deepEqual(found, pins);
  const { neutralFifthPose, ...folded } = source.pose(0);
  assert.equal(neutralFifthPose.kind, "fifth-calyx-neutral-sampled");
  assert.equal(neutralFifthPose.sample, 0);
  assert.deepEqual(folded, donor);
});
test("latest neutral zero includes both real young grafts and the historical reader stays historical", () => {
  const c = client(),
    historical = buildBorageFifthYoungIncludedCorolla(),
    folded = c.buildBorageFifthCalyxNeutralPose(0);
  assert.equal(
    folded.faceOwners.filter((s) => s.startsWith(stamen)).length,
    1050,
    "old authority silently dropped true stamen faces",
  );
  assert.equal(folded.faceOwners.filter((s) => s.startsWith(pad)).length, 510);
  assert.equal(
    folded.vertexOwners.filter((s) => s.startsWith(stamen)).length,
    515,
  );
  assert.equal(
    folded.vertexOwners.filter((s) => s.startsWith(pad)).length,
    245,
  );
  assert.deepEqual(folded.fifthYoungAndroecium, donor.fifthYoungAndroecium);
  assert.deepEqual(folded.sixthYoungPads, donor.sixthYoungPads);
  assert.equal(folded.youngBudFifth.floor.center, 25352);
  assert.equal(folded.sixthYoungBud.proofFloor.center, 25929);
  assert.equal(folded.upperCyme.firstFace, 47608);
  assert.ok(
    stamenSlots.every(
      (i) =>
        folded.faceOwners[i].startsWith(stamen) &&
        folded.faceIds[i] === donor.faceIds[i] &&
        !historical.faceOwners[i].startsWith(stamen),
    ),
  );
  const reader = readBorageOriginalStatic(historical);
  assert.equal(reader.mesh.index.length / 3, 92460);
  assert.equal(reader.manifest.surfaces.length, 172);
  assert.throws(
    () => readBorageOriginalStatic(folded),
    /unknown vertex owner borage-original\/cluster\/6\/immature-staminal-pad\/0/,
  );
  assert.throws(
    () => c.prepareBorageFifthCalyxNeutralSamples(historical as typeof donor),
    /exact fifth.*(held|identity)/,
  );
});

test("all 33 real emitted poses hold every foreign and pinned byte, use bounded individual flares, and preserve topology", (t) => {
  const { pose } = client().prepareBorageFifthCalyxNeutralSamples(donor);
  const open = pose(1),
    weights = arrayHash(open.referencePosition);
  const folded = donor.referencePosition;
  const stations = [
    [-122.39, 24, 28, 0.033],
    [-58.35, 23, 29, 0.04],
    [4.37, 27, 29, 0.031],
    [78.49, 28, 31, 0.044],
    [158.83, 30, 23, 0.035],
  ];
  for (const i of moved) {
    const id = donor.vertexIds[i].match(/\/v\/(outer|inner)\/(\d+)\/\d+$/)!;
    const r = Number(id[2]),
      u = (r - 10) / 7,
      w = id[1] === "outer" ? u * u * (3 - 2 * u) : [0.82, 0.46, 0.16][r];
    const x = evaluate(folded, i, first),
      y = evaluate(folded, i, side),
      d = Math.hypot(x, y);
    const theta = (Math.atan2(y, x) * 180) / Math.PI;
    let gain = 0.004;
    for (const [b, l, h, A] of stations) {
      const a =
        (Math.atan2(
          Math.sin(((theta - b) * Math.PI) / 180),
          Math.cos(((theta - b) * Math.PI) / 180),
        ) *
          180) /
        Math.PI;
      const k = a / (a < 0 ? l : h);
      if (Math.abs(k) < 1) gain += A * (1 - k * k) ** 2;
    }
    for (let j = 0; j < 3; j++) {
      const predicted =
        folded[i * 3 + j] + R * w * gain * ((x * first[j] + y * side[j]) / d);
      assert.ok(
        Math.abs(predicted - open.referencePosition[i * 3 + j]) < 2e-15,
        "wrong actual five-sector endpoint field",
      );
    }
  }
  assert.notEqual(weights, arrayHash(donor.referencePosition));
  for (let j = 0; j < 33; j++) {
    const weight = j / 32,
      p = pose(weight);
    assert.equal(p.neutralFifthPose.sample, j);
    assert.equal(p.neutralFifthPose.weight, weight);
    assert.equal(p.neutralFifthPose.family, "folded-to-distal-flare");
    assert.equal(p.neutralFifthPose.intervals, "not-certified");
    const { referencePosition, position, neutralFifthPose, ...rest } = p;
    const { referencePosition: old, position: q, ...oldRest } = donor;
    assert.deepEqual(rest, oldRest);
    assert.ok(
      position.every((x, k) => Object.is(x, Math.fround(referencePosition[k]))),
    );
    for (const i of moved)
      for (let k = 3 * i; k < 3 * i + 3; k++) {
        const y =
          j === 0
            ? old[k]
            : j === 32
              ? open.referencePosition[k]
              : (1 - weight) * old[k] + weight * open.referencePosition[k];
        assert.ok(
          Object.is(y, referencePosition[k]),
          "unapproved evaluated field",
        );
      }
    for (const i of landmarks)
      for (let k = 3 * i; k < 3 * i + 3; k++)
        assert.ok(Object.is(q[k], position[k]));
    for (const b of [referencePosition, position]) {
      const quality = checkGeometry(b, weight);
      if (j === 0 || j === 12 || j === 32)
        t.diagnostic(
          JSON.stringify({
            encoding: b.constructor.name,
            sample: neutralFifthPose.sample,
            ...quality,
          }),
        );
    }
  }
});
test("only exact certified sample indices are available, including public-to-geometry fold, flare and .375", () => {
  const c = client(),
    { pose } = c.prepareBorageFifthCalyxNeutralSamples();
  for (const weight of [
    -1,
    1.01,
    NaN,
    Infinity,
    0.1,
    0.375 + 1e-9,
    0.375 - Number.EPSILON,
  ]) {
    assert.throws(() => pose(weight), /sample/);
    assert.throws(() => c.buildBorageFifthCalyxNeutralPose(weight), /sample/);
  }
  for (const x of [0, 0.375, 1])
    assert.deepEqual(c.buildBorageFifthCalyxNeutralPose(x), pose(x));
});
test("donor alias can mutate neither a prepared field nor any later reference or stage", () => {
  const x = structuredClone(donor),
    ready = client().prepareBorageFifthCalyxNeutralSamples(x);
  const send = ready.pose(0.375),
    stable = ready.pose(0.375);
  send.referencePosition[0] = 4;
  send.position[1] = 3;
  send.index[0] = 1;
  send.upperCyme.branches[0].tip.nod = 9;
  x.referencePosition[0] = 5;
  x.fifthIncludedCorolla.inner[0][0] = 1;
  x.fifthYoungAndroecium.stamens[0].head[0][0] = 0;
  send.sixthYoungPads.pads[0].rings[0][0] = 0;
  assert.deepEqual(ready.pose(0.375), stable);
});
test("one ULP, wrong collar, forged field ownership or new included tissue, and broken stage fail closed", () => {
  const x = client();
  const rejects = (patch: (d: typeof donor) => void) => {
    const q = structuredClone(donor);
    patch(q);
    assert.throws(
      () => x.prepareBorageFifthCalyxNeutralSamples(q),
      /exact fifth|held|identity/i,
    );
  };
  rejects((m) => {
    m.youngBudFifth.outer[10][0] = m.youngBudFifth.inner[3][0];
  });
  rejects((m) => {
    m.vertexOwners[keep.outer[11][3]] = ns + "/foreign";
  });
  rejects((m) => {
    m.faceIds[affected[0]] += "/alternate";
  });
  rejects((m) => {
    m.index[affected[1] * 3 + 1] = m.index[affected[1] * 3 + 2];
  });
  rejects((m) => {
    const k = 3 * keep.outer[10][6];
    const v = new BigUint64Array(m.referencePosition.buffer);
    v[k] += 1n;
  });
  rejects((m) => {
    const i = donor.fifthIncludedCorolla.inner[3][1];
    m.referencePosition[3 * i] += 1e-6;
  });
  rejects((m) => {
    const i = m.sixthYoungPads.pads[2].crest;
    new Uint32Array(m.position.buffer)[3 * i] += 1;
  });
  rejects((m) => {
    const site = m.fifthYoungAndroecium.stamens[0];
    site.rim[0] = site.stalk[0][0];
  });
  rejects((m) => {
    const f = stamenSlots[12];
    m.index[3 * f] = m.index[3 * f + 1];
  });
  rejects((m) => {
    m.sixthYoungBud.proofFloor.center = m.youngBudFifth.floor.center;
  });
  rejects((m) => {
    Object.assign(m.sixthYoungPads.pads[0].rim, { foreign: true });
  });
  rejects((m) => {
    Object.assign(m.position, { foreign: true });
  });
  rejects((m) => {
    m.upperCyme.branches[0].tip.scale = 0;
  });
  rejects((m) => {
    m.upperCyme.branches[0].tip.delay = NaN;
  });
});
test("an enlarged, reverted or foreign substituted output is not the admitted radial envelope", () => {
  const p = client().buildBorageFifthCalyxNeutralPose(1),
    bad = p.referencePosition.slice(),
    movedID = guides[3];
  for (let j = 3 * movedID; j < 3 * movedID + 3; j++)
    bad[j] =
      donor.referencePosition[j] + 4 * (bad[j] - donor.referencePosition[j]);
  assert.throws(() => checkGeometry(bad, 1), /radial action/);
  assert.throws(() => checkGeometry(donor.referencePosition, 1), /missing/);
  const older = p.referencePosition.slice();
  older[3 * donor.youngBudFifth.floor.center] += 1e-6;
  assert.throws(() => checkGeometry(older, 1), /held point/);
});
