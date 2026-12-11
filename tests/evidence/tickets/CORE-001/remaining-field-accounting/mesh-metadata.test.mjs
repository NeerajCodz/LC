import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
const oracleUrl = new URL("./frozen-oracle.mjs", import.meta.url);
async function api() {
  assert.ok(existsSync(oracleUrl), "missing exact frozen metadata oracle");
  return import(oracleUrl);
}
const keys = (g) => Object.keys(g.attributes).sort();
const data = (a) => Array.from(a.array);
const same = (a, b) => assert.deepEqual(data(a), data(b));
function finite(g) {
  for (const a of [
    ...Object.values(g.attributes),
    ...Object.values(g.morphAttributes).flat(),
  ])
    for (const n of a.array) assert.ok(Number.isFinite(n));
  assert.ok(g.index);
  assert.equal(g.index.count % 3, 0);
  for (const n of g.index.array)
    assert.ok(
      Number.isSafeInteger(n) && n >= 0 && n < g.getAttribute("position").count,
    );
}
const surface = (overrides = {}) => ({
  name: "synthetic-plane",
  cluster: 0,
  role: "petal",
  thickness: 0.015,
  sample: (u, v, open) => [
    u * 0.4,
    v * (0.3 + 0.5 * open),
    0.05 * u * v * open,
  ],
  ...overrides,
});
const organ = (overrides = {}) => ({
  name: "synthetic-axis",
  cluster: 0,
  points: [
    [0, 0, 0],
    [0.05, 0.5, 0.1],
    [0.1, 1, 0],
  ],
  radius: 0.1,
  color: "#668844",
  ...overrides,
});
const cluster = {
  position: [2, 3, 4],
  rotation: [0, 0, 0],
  scale: 1,
  nod: 0.015,
};

test("real shell/tube/surface inventory distinguishes absent UV and paired absolute closed/pressed targets", async () => {
  const { model, load } = await api(),
    { createParametricShell } = load("lib/three/parametricShell.ts"),
    { createOrganicTube } = load("lib/three/organicTube.ts");
  const shell = createParametricShell({ ...surface(), columns: 3, rows: 3 }),
    tube = createOrganicTube(organ());
  const plain = model.specimenGeometry(surface(), "low"),
    pressed = model.specimenGeometry(
      surface({
        pressureSample: (u, v, open) => [
          u * 0.3,
          v * (0.3 + 0.5 * open),
          0.1 + v * 0.1,
        ],
      }),
      "low",
    );
  try {
    assert.deepEqual(keys(shell), ["color", "normal", "position", "uv"]);
    assert.deepEqual(keys(tube), ["color", "normal", "position"]);
    assert.deepEqual(keys(plain), [
      "color",
      "normal",
      "position",
      "tissueSide",
      "uv",
    ]);
    for (const g of [shell, tube, plain, pressed]) finite(g);
    assert.equal(tube.getAttribute("uv"), undefined);
    assert.equal(tube.morphAttributes.position, undefined);
    assert.equal(shell.morphTargetsRelative, false);
    assert.equal(plain.morphAttributes.position.length, 1);
    assert.equal(plain.morphAttributes.normal.length, 1);
    assert.equal(pressed.morphAttributes.position.length, 2);
    assert.equal(pressed.morphAttributes.normal.length, 2);
    same(
      plain.morphAttributes.position[0],
      pressed.morphAttributes.position[0],
    );
    same(plain.morphAttributes.normal[0], pressed.morphAttributes.normal[0]);
    assert.notDeepEqual(
      data(pressed.morphAttributes.position[0]),
      data(pressed.morphAttributes.position[1]),
    );
  } finally {
    for (const g of [shell, tube, plain, pressed]) g.dispose();
  }
});
test("actual folded organ geometry preserves radius/endRadius coupling and matched normals", async () => {
  const { model, load } = await api(),
    { createOrganicTube } = load("lib/three/organicTube.ts");
  for (const distal of [undefined, 0.04]) {
    const o = organ({
      foldedPoints: [
        [0, 0, 0],
        [0.02, 0.25, 0.07],
        [0.03, 0.5, 0.02],
      ],
      foldedRadius: 0.05,
      ...(distal === undefined ? {} : { endRadius: distal }),
    });
    const actual = model.specimenOrganGeometry(o, "high");
    const expected = createOrganicTube({
      ...o,
      points: o.foldedPoints,
      radius: 0.05,
      endRadius: distal === undefined ? 0.03 : 0.02,
      segments: 24,
      sides: 12,
      grain: 0.025,
    });
    try {
      finite(actual);
      same(
        actual.morphAttributes.position[0],
        expected.getAttribute("position"),
      );
      same(actual.morphAttributes.normal[0], expected.getAttribute("normal"));
      assert.notDeepEqual(
        data(actual.getAttribute("position")),
        data(actual.morphAttributes.position[0]),
      );
    } finally {
      actual.dispose();
      expected.dispose();
    }
  }
  const ordinary = model.specimenOrganGeometry(organ(), "high"),
    fallback = model.specimenOrganGeometry(
      organ({ foldedPoints: organ().points }),
      "high",
    );
  try {
    same(
      ordinary.getAttribute("position"),
      fallback.morphAttributes.position[0],
    );
    same(ordinary.getAttribute("normal"), fallback.morphAttributes.normal[0]);
  } finally {
    ordinary.dispose();
    fallback.dispose();
  }
});
test("actual LOD retains carrier axial detail, explicit overview sides and original fine-organ ordinal", async () => {
  const { model } = await api();
  for (const [quality, override, count] of [
    ["overview", undefined, 14],
    ["overview", 8, 26],
    ["low", undefined, 79],
    ["high", undefined, 302],
  ]) {
    const g = model.specimenOrganGeometry(
      organ(override === undefined ? {} : { overviewSides: override }),
      quality,
    );
    try {
      finite(g);
      assert.equal(g.getAttribute("position").count, count);
    } finally {
      g.dispose();
    }
  }
  const m = {
    clusters: [cluster, cluster],
    surfaces: [],
    organs: [
      organ({ name: "fine0", fine: true, cluster: 1 }),
      organ({ name: "fine1", fine: true }),
      organ({ name: "normal2" }),
      organ({ name: "fine3", fine: true }),
      organ({ name: "fine4", fine: true }),
    ],
  };
  const low = model.specimenOrganParts(m, 0, "low", false),
    high = model.specimenOrganParts(m, 0, "high", false);
  try {
    assert.deepEqual(
      low.map((p) => p.organ.name),
      ["normal2", "fine3"],
    );
    assert.deepEqual(
      high.map((p) => p.organ.name),
      ["fine1", "normal2", "fine3", "fine4"],
    );
  } finally {
    for (const p of [...low, ...high]) p.geometry.dispose();
  }
});
test("explicit bloom membership overrides labels and mixed partitions fill identity normal/position targets", async () => {
  const { model } = await api();
  assert.equal(
    model.specimenOrganFollowsBloom({ name: "anther", bloomMorph: false }),
    false,
  );
  assert.equal(
    model.specimenOrganFollowsBloom({ name: "axis", bloomMorph: true }),
    true,
  );
  assert.equal(model.specimenOrganFollowsBloom({ name: "stamen" }), true);
  assert.equal(model.specimenOrganFollowsBloom({ name: "axis" }), false);
  const m = {
    clusters: [cluster],
    surfaces: [],
    organs: [
      organ({
        name: "anther",
        foldedPoints: [
          [0, 0, 0],
          [0.05, 0.2, 0],
        ],
      }),
      organ({ name: "style" }),
      organ({ name: "stigma", bloomMorph: false }),
    ],
  };
  const parts = model.specimenOrganParts(m, 0, "low", true);
  try {
    assert.equal(parts.length, 2);
    const g = parts[1].geometry;
    assert.equal(g.morphAttributes.position.length, 1);
    assert.notEqual(g.getAttribute("position"), g.morphAttributes.position[0]);
    same(g.getAttribute("position"), g.morphAttributes.position[0]);
    same(g.getAttribute("normal"), g.morphAttributes.normal[0]);
  } finally {
    for (const p of parts) p.geometry.dispose();
  }
});
test("actual surface batch retains closed/pressed named attributes, local coordinates and separate transformed bounds", async () => {
  const { model, load } = await api(),
    { createSurfaceBatch, surfaceBatchGroups } = load(
      "lib/three/surfaceBatch.ts",
    );
  const s = surface({
    pressureSample: (u, v, open) => [
      u * 0.3,
      v * (0.3 + 0.5 * open),
      0.1 + v * 0.1,
    ],
  });
  const plain = model.specimenGeometry(s, "low"),
    batch = createSurfaceBatch([{ surface: s, index: 2 }], [cluster], "low");
  try {
    finite(batch);
    assert.deepEqual(keys(batch), [
      "color",
      "lcBloomStart",
      "lcClosedNormal",
      "lcClosedPosition",
      "lcClusterIndex",
      "lcPressedNormal",
      "lcPressedPosition",
      "normal",
      "position",
      "tissueSide",
      "uv",
    ]);
    assert.deepEqual(batch.morphAttributes, {});
    same(batch.getAttribute("position"), plain.getAttribute("position"));
    same(
      batch.getAttribute("lcClosedPosition"),
      plain.morphAttributes.position[0],
    );
    same(batch.getAttribute("lcClosedNormal"), plain.morphAttributes.normal[0]);
    same(
      batch.getAttribute("lcPressedPosition"),
      plain.morphAttributes.position[1],
    );
    same(
      batch.getAttribute("lcPressedNormal"),
      plain.morphAttributes.normal[1],
    );
    assert.ok(data(batch.getAttribute("lcClusterIndex")).every((n) => n === 0));
    assert.ok(data(batch.getAttribute("lcBloomStart")).every((n) => n > 0));
    const local = batch.userData.lcBatchBounds[0].box;
    for (const [k, shift] of [
      ["x", 2],
      ["y", 3],
      ["z", 4],
    ]) {
      assert.ok(
        Math.abs(batch.boundingBox.min[k] - (local.min[k] + shift - 0.025)) <
          1e-12,
      );
      assert.ok(
        Math.abs(batch.boundingBox.max[k] - (local.max[k] + shift + 0.025)) <
          1e-12,
      );
    }
    const groups = surfaceBatchGroups({
      clusters: [cluster],
      organs: [],
      surfaces: [
        s,
        surface(),
        surface({ role: "calyx" }),
        surface({ tissue: "inner" }),
      ],
    });
    assert.equal(groups.length, 4);
    assert.throws(() => createSurfaceBatch([]), /needs anatomy/);
  } finally {
    plain.dispose();
    batch.dispose();
  }
});
test("actual organ batch separates static identity, included half-scale fallback and existing folded geometry", async () => {
  const { load } = await api(),
    { createOrganBatch } = load("lib/three/organBatch.ts");
  for (const included of [false, true]) {
    const m = {
      clusters: [cluster],
      surfaces: [surface()],
      organs: [organ({ name: included ? "stamen" : "axis" })],
    };
    const batch = createOrganBatch(m, { included, clusters: [0] });
    try {
      finite(batch);
      assert.equal(batch.getAttribute("uv"), undefined);
      assert.deepEqual(keys(batch), [
        "color",
        "lcBloomStart",
        "lcClosedNormal",
        "lcClosedPosition",
        "lcClusterIndex",
        "normal",
        "position",
      ]);
      assert.deepEqual(batch.morphAttributes, {});
      const p = data(batch.getAttribute("position")),
        closed = data(batch.getAttribute("lcClosedPosition"));
      assert.deepEqual(
        closed,
        included ? p.map((n) => Math.fround(n * 0.5)) : p,
      );
      same(batch.getAttribute("lcClosedNormal"), batch.getAttribute("normal"));
    } finally {
      batch.dispose();
    }
  }
  const m = {
    clusters: [cluster],
    surfaces: [],
    organs: [
      organ({
        name: "stamen",
        foldedPoints: [
          [0, 0, 0],
          [0.1, 0.3, 0],
        ],
      }),
      organ({ name: "style" }),
    ],
  };
  const batch = createOrganBatch(m, { included: true, clusters: [0] });
  try {
    finite(batch);
    assert.notDeepEqual(
      data(batch.getAttribute("lcClosedPosition")),
      data(batch.getAttribute("position")).map((n) => Math.fround(n * 0.5)),
    );
  } finally {
    batch.dispose();
  }
});
test("actual batching eligibility does not enable detailed physics or treat source grouping as stable identity", async () => {
  const { model } = await api();
  const m = { clusters: [], surfaces: [], organs: [] };
  assert.equal(model.specimenSurfaceBatching(m, "overview"), true);
  assert.equal(model.specimenSurfaceBatching(m, "high"), false);
  assert.equal(
    model.specimenSurfaceBatching(
      { ...m, ambientSurfaceBatching: true },
      "high",
    ),
    true,
  );
  for (const q of ["overview", "low", "high"])
    assert.equal(
      model.specimenSurfaceBatching(
        { ...m, ambientSurfaceBatching: true },
        q,
        "detailed",
      ),
      false,
    );
});
test("actual instanced prototype path retains organs and supplies identity folds without inventing UV or pressure support", async () => {
  const { load } = await api(),
    { specimenInstanceGeometry } = load("lib/three/floretInstances.ts");
  const group = {
    name: "synthetic-prototype",
    cluster: 0,
    surfaces: [
      surface({
        pressureSample: (u, v) => [u, v, 1],
        outerSide: -1,
        minimumColumns: 90,
        minimumRows: 90,
      }),
    ],
    organs: [organ()],
    poses: [
      {
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: 1,
        delay: 0,
        phase: 0,
      },
    ],
  };
  const result = specimenInstanceGeometry(group, "low");
  try {
    assert.equal(result.surfaces.length, 1);
    assert.equal(result.organs.length, 1);
    const [s] = result.surfaces,
      [o] = result.organs;
    for (const g of [...result.surfaces, ...result.organs]) finite(g);
    assert.equal(s.morphAttributes.position.length, 1);
    assert.equal(s.getAttribute("position").count, 84);
    assert.equal(s.getAttribute("tissueSide").getX(0), 1);
    assert.equal(o.getAttribute("uv"), undefined);
    same(o.getAttribute("position"), o.morphAttributes.position[0]);
    same(o.getAttribute("normal"), o.morphAttributes.normal[0]);
    assert.equal(group.poses.length, 1);
  } finally {
    for (const g of [...result.surfaces, ...result.organs]) g.dispose();
  }
});
test("real profile geometry preserves finite folded normals and material-only spots do not alter mesh", async () => {
  const { load } = await api(),
    { createPetalGeometry } = load("lib/three/geometry.ts");
  const profile = {
    length: 0.8,
    width: 0.6,
    cup: 0.2,
    curl: 0.1,
    edge: 0.01,
    ripple: 0.02,
    twist: 0.03,
    taper: 0.8,
    thickness: 0.01,
    marginTeeth: 8,
    marginDepth: 0.03,
    lobes: 0.1,
  };
  const a = createPetalGeometry(profile, 123, "overview"),
    b = createPetalGeometry({ ...profile, spots: 1 }, 123, "overview");
  try {
    finite(a);
    finite(b);
    same(a.getAttribute("position"), b.getAttribute("position"));
    same(a.morphAttributes.normal[0], b.morphAttributes.normal[0]);
    assert.equal(a.morphAttributes.normal.length, 1);
    assert.notDeepEqual(
      data(a.getAttribute("normal")),
      data(a.morphAttributes.normal[0]),
    );
    assert.equal(a.getAttribute("position").count, 350);
  } finally {
    a.dispose();
    b.dispose();
  }
});
