import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const oracleURL = new URL("./surface-frozen-oracle.mjs", import.meta.url);
async function oracle() {
  assert.ok(
    existsSync(fileURLToPath(oracleURL)),
    "missing actual frozen source CPU oracle",
  );
  return import(oracleURL.href);
}
const sample = (u, v, open) => [u, v, open * (0.1 + u * v)];
const surface = (changes = {}) => ({
  name: "synthetic-surface",
  cluster: 0,
  role: "petal",
  sample,
  thickness: 0.02,
  ...changes,
});
const model = (...surfaces) => ({ surfaces, clusters: [], organs: [] });
const finite = (a) => {
  for (const value of a) assert.ok(Number.isFinite(value));
};
test("loads unchanged pinned source and actual CPU dependencies, rejecting changed source signatures", async () => {
  const o = await oracle();
  assert.equal(o.revision, "6c3604f3b660f96d1cb708fa9261b44c0e8a78d5");
  assert.equal(o.toolchain.typescript, "6.0.3");
  assert.equal(o.toolchain.three, "185");
  assert.equal(o.loadedSourceCount, 6);
  const source = o.frozenText("lib/three/specimenModel.ts");
  assert.throws(
    () =>
      o.verifySource(
        "lib/three/specimenModel.ts",
        Buffer.from(source.replace("name: string;", "name: number;")),
      ),
    /source drift/,
  );
});
test("actual cage selection uses independent constrained defaults and effective solver coefficients", async () => {
  const { specimenCages } = await oracle();
  for (const constrained of [false, true]) {
    const p = specimenCages(model(surface({ flexible: true })), constrained)
      .patches[0];
    assert.deepEqual([p.columns, p.rows], [3, 5]);
    assert.equal(p.compliance, 0.00008);
    assert.equal(p.shapeCompliance, 0.01);
    assert.equal(p.periodic, false);
    finite(p.open);
    finite(p.folded);
  }
  const s = surface({ flexible: true, cage: [7, 8], compliance: 0.002 });
  const desktop = specimenCages(model(s), false).patches[0],
    constrained = specimenCages(model(s), true).patches[0];
  assert.deepEqual([desktop.columns, desktop.rows], [7, 8]);
  assert.deepEqual([constrained.columns, constrained.rows], [3, 5]);
  assert.equal(constrained.shapeCompliance, 0.25);
  assert.throws(
    () => assert.deepEqual([constrained.columns, constrained.rows], s.cage),
    "wrong desktop fallback must be distinguishable",
  );
  const mobile = specimenCages(
    model({ ...s, mobileCage: [4, 6], shapeCompliance: 0.7 }),
    true,
  ).patches[0];
  assert.deepEqual([mobile.columns, mobile.rows], [4, 6]);
  assert.equal(mobile.compliance, 0.002);
  assert.equal(mobile.shapeCompliance, 0.7);
});
test("actual flexible and obstacle participation retain different pin rows", async () => {
  const { specimenCages, PetalDynamics } = await oracle();
  const { indices, patches } = specimenCages(
    model(
      surface(),
      surface({ flexible: true }),
      surface({ contactObstacle: true }),
    ),
    false,
  );
  assert.deepEqual(indices, [1, 2]);
  assert.equal(patches[0].pinRows, 1);
  assert.equal(patches[1].pinRows, 6);
  const dynamics = new PetalDynamics(patches);
  assert.equal(
    [...dynamics.inverseMass.slice(0, 24)].filter((x) => x === 0).length,
    4,
  );
  assert.ok(dynamics.inverseMass.slice(24).every((x) => x === 0));
  finite(dynamics.positions);
});
test("actual midrib pins distinguish periodic and nonperiodic cage strides", async () => {
  const { specimenCages, PetalDynamics, applySpecimenPins } = await oracle();
  for (const periodic of [false, true]) {
    const m = model(
      surface({ flexible: true, pinMidrib: true, periodic, cage: [4, 3] }),
    );
    const { indices, patches } = specimenCages(m, false),
      d = new PetalDynamics(patches);
    const before = d.inverseMass.slice();
    applySpecimenPins(d, m, indices);
    const stride = periodic ? 4 : 5;
    for (let row = 0; row <= 3; row++)
      assert.equal(d.inverseMass[row * stride + Math.floor(stride / 2)], 0);
    assert.equal(
      [...d.inverseMass].filter((value, index) => value !== before[index])
        .length,
      3,
    );
  }
});
test("actual shell overview/minimum floors remain separate from cage resolution", async () => {
  const { specimenGeometry } = await oracle();
  for (const [changes, expected] of [
    [{}, 98],
    [{ periodic: true }, 336],
    [
      {
        overviewColumns: 8,
        overviewRows: 4,
        minimumColumns: 10,
        minimumRows: 7,
      },
      176,
    ],
  ]) {
    const g = specimenGeometry(surface(changes), "overview");
    try {
      assert.equal(g.getAttribute("position").count, expected);
      finite(g.getAttribute("position").array);
    } finally {
      g.dispose();
    }
  }
  const g = specimenGeometry(
    surface({
      overviewColumns: 50,
      overviewRows: 50,
      minimumColumns: 14,
      minimumRows: 19,
    }),
    "low",
  );
  try {
    assert.equal(g.getAttribute("position").count, 600);
  } finally {
    g.dispose();
  }
});
test("actual periodic shell probes nominal UV across the seam without clamping", async () => {
  const { specimenGeometry } = await oracle();
  const samples = [];
  const ring = (u, v, open) => {
    samples.push([u, v, open]);
    return [
      Math.cos(u * 2 * Math.PI),
      v,
      Math.sin(u * 2 * Math.PI) * (0.5 + open / 2),
    ];
  };
  const g = specimenGeometry(
    surface({ periodic: true, sample: ring }),
    "overview",
  );
  try {
    assert.ok(samples.some(([u]) => u === -0.0001));
    assert.ok(samples.some(([u]) => u === 0.0001));
    assert.ok(samples.every(([, v]) => v >= 0 && v <= 1));
    finite(g.getAttribute("normal").array);
  } finally {
    g.dispose();
  }
  assert.throws(
    () =>
      specimenGeometry(
        surface({
          periodic: true,
          sample(u, v, open) {
            assert.ok(
              u >= 0 && u <= 1,
              "blanket UV range rejection changes the source",
            );
            return ring(u, v, open);
          },
        }),
        "overview",
      ),
    /blanket UV/,
  );
});
test("actual outerSide classification does not change winding or thickness geometry", async () => {
  const { specimenGeometry } = await oracle();
  const a = specimenGeometry(surface(), "overview"),
    b = specimenGeometry(surface({ outerSide: -1 }), "overview"),
    c = specimenGeometry(surface({ thickness: 0.05 }), "overview");
  try {
    assert.deepEqual(a.index.array, b.index.array);
    assert.deepEqual(
      a.getAttribute("position").array,
      b.getAttribute("position").array,
    );
    assert.deepEqual(
      Array.from(b.getAttribute("tissueSide").array),
      Array.from(a.getAttribute("tissueSide").array, (x) => -x),
    );
    assert.notDeepEqual(
      a.getAttribute("position").array,
      c.getAttribute("position").array,
    );
    assert.deepEqual(a.index.array, c.index.array);
  } finally {
    a.dispose();
    b.dispose();
    c.dispose();
  }
});
test("actual pressure shapes remain distinct from open/folded targets and thickness", async () => {
  const { specimenGeometry, specimenCages } = await oracle();
  const pressureSample = (u, v, open) => [u, v, 0.7 + open * 0.2];
  const s = surface({ flexible: true, pressureSample });
  const g = specimenGeometry(s, "overview"),
    base = specimenGeometry(surface(), "overview");
  try {
    assert.equal(g.morphAttributes.position.length, 2);
    assert.equal(g.morphAttributes.normal.length, 2);
    assert.deepEqual(
      g.morphAttributes.position[0].array,
      base.morphAttributes.position[0].array,
    );
    assert.notDeepEqual(
      g.morphAttributes.position[1].array,
      g.morphAttributes.position[0].array,
    );
    finite(g.morphAttributes.position[1].array);
    finite(g.morphAttributes.normal[1].array);
    const p = specimenCages(model(s), false).patches[0];
    assert.equal(p.thickness, 0.02);
    assert.ok(p.pressure);
    finite(p.pressure);
    assert.notDeepEqual(p.open, p.pressure);
    assert.notDeepEqual(p.folded, p.pressure);
  } finally {
    g.dispose();
    base.dispose();
  }
});
const cohesion = (changes = {}) =>
  surface({
    flexible: true,
    closedCohesion: { group: 1, release: 0.45 },
    ...changes,
  });
test("actual cohesion accepts a matching pair with optional false and explicit persistent behavior", async () => {
  const { specimenCages, PetalDynamics } = await oracle();
  for (const persistent of [undefined, false, true]) {
    const value = {
      group: 1,
      release: 0.45,
      ...(persistent === undefined ? {} : { persistent }),
    };
    const patches = specimenCages(
      model(
        cohesion({ closedCohesion: value }),
        cohesion({ closedCohesion: { ...value } }),
      ),
      false,
    ).patches;
    assert.deepEqual(patches[0].closedCohesion, value);
    const d = new PetalDynamics(patches);
    finite(d.positions);
    assert.equal(d.patches.length, 2);
  }
  const patches = specimenCages(
    model(
      cohesion(),
      cohesion({
        closedCohesion: { group: 1, release: 0.45, persistent: false },
      }),
    ),
    false,
  ).patches;
  assert.doesNotThrow(() => new PetalDynamics(patches));
});
test("actual model rejects each incompatible cohesion membership category", async () => {
  const { specimenCages } = await oracle();
  for (const change of [
    { flexible: false },
    { pinMidrib: true },
    { cageAttachment: { surface: surface(), uv: (u, v) => [u, v] } },
    { cluster: 1 },
  ]) {
    assert.throws(
      () => specimenCages(model(cohesion(), cohesion(change)), false),
      /Closed cohesion requires/,
    );
  }
});
test("actual dynamics rejects invalid group/release, periodic, singleton and mismatched cohesion grids", async () => {
  const { specimenCages, PetalDynamics } = await oracle();
  const run = (...s) =>
    new PetalDynamics(specimenCages(model(...s), false).patches);
  for (const group of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN])
    assert.throws(
      () =>
        run(cohesion({ closedCohesion: { group, release: 0.45 } }), cohesion()),
      /valid group\/release/,
    );
  for (const release of [0, -1, 1.1, NaN, Infinity])
    assert.throws(
      () =>
        run(cohesion({ closedCohesion: { group: 1, release } }), cohesion()),
      /valid group\/release/,
    );
  assert.throws(
    () => run(cohesion({ periodic: true }), cohesion({ periodic: true })),
    /nonperiodic cage/,
  );
  assert.throws(() => run(cohesion()), /matching row grids/);
  for (const change of [
    { cage: [4, 5] },
    { cage: [3, 6] },
    { closedCohesion: { group: 1, release: 0.7 } },
    { closedCohesion: { group: 1, release: 0.45, persistent: true } },
  ])
    assert.throws(
      () => run(cohesion(), cohesion(change)),
      /matching row grids/,
    );
  const patches = specimenCages(model(cohesion(), cohesion()), false).patches;
  patches[1].pinRows = 2;
  assert.throws(() => new PetalDynamics(patches), /matching row grids/);
});
const attachmentPair = () => {
  const carrier = surface({ flexible: true });
  return {
    carrier,
    attached: surface({
      name: "synthetic-attached",
      sample: (u, v, open) => [5 + u, 2 + v, open],
      cageAttachment: { surface: carrier, uv: () => [0.25, 0.5] },
    }),
  };
};
test("actual attachments retain carrier identity and move the root to the sampled carrier grid", async () => {
  const { specimenCages, specimenGeometry } = await oracle();
  const { carrier, attached } = attachmentPair();
  carrier.thickness = 0;
  attached.thickness = 0;
  const { indices, patches } = specimenCages(model(carrier, attached), false);
  assert.deepEqual(indices, [0]);
  assert.equal(patches.length, 1);
  assert.equal(attached.cageAttachment.surface, carrier);
  const g = specimenGeometry(attached, "overview");
  try {
    const first = Array.from(g.getAttribute("position").array.slice(0, 3));
    assert.ok(
      Math.abs(first[0] - 0.25) < 1e-7 && Math.abs(first[1] - 0.5) < 1e-7,
    );
    assert.notDeepEqual(first, attached.sample(0, 0, 1));
    finite(g.getAttribute("position").array);
  } finally {
    g.dispose();
  }
});
test("actual attachment validation rejects every forbidden carrier and attached-tissue category", async () => {
  const { specimenCages } = await oracle();
  for (const mutate of [
    (p) => (p.attached.cageAttachment.surface = surface({ flexible: true })),
    (p) => (p.carrier.flexible = false),
    (p) =>
      (p.carrier.cageAttachment = {
        surface: surface({ flexible: true }),
        uv: (u, v) => [u, v],
      }),
    (p) => (p.carrier.pressureSample = sample),
    (p) => (p.carrier.cluster = 1),
    (p) => (p.attached.flexible = true),
    (p) => (p.attached.contactObstacle = true),
    (p) => (p.attached.pressureSample = sample),
  ]) {
    const pair = attachmentPair();
    mutate(pair);
    assert.throws(
      () => specimenCages(model(pair.carrier, pair.attached), false),
      /Attached cage tissue requires/,
    );
  }
});

test("actual cohesion persistence changes openness-release metadata without a copied solver rule", async () => {
  const { specimenCages, PetalDynamics } = await oracle();
  for (const persistent of [undefined, false, true]) {
    const meta = {
      group: 2,
      release: 0.45,
      ...(persistent === undefined ? {} : { persistent }),
    };
    const d = new PetalDynamics(
      specimenCages(
        model(
          cohesion({ closedCohesion: meta }),
          cohesion({ closedCohesion: { ...meta } }),
        ),
        false,
      ).patches,
    );
    d.setRest(0, 0);
    d.setRest(1, 0);
    d.reset();
    // Read-only observation of frozen TS-private metadata, not a portable API.
    assert.equal(d.cohesion.weights[0], 1);
    d.setRest(0, 1);
    d.setRest(1, 1);
    d.reset();
    assert.equal(d.cohesion.weights[0], persistent === true ? 1 : 0);
    finite(d.rest);
    finite(d.positions);
  }
});
test("actual carrier delay uses zero by default and preserves source ordinal phase", async () => {
  const { specimenOrganCarrier } = await oracle();
  const a = surface({ role: "calyx", delay: 0.9 }),
    b = surface({ role: "petal" });
  assert.deepEqual(specimenOrganCarrier(model(a, b), 0), {
    delay: 0,
    phase: 0.31,
  });
  assert.deepEqual(specimenOrganCarrier(model(a, { ...b, delay: 0.25 }), 0), {
    delay: 0.25,
    phase: 0.31,
  });
  assert.deepEqual(specimenOrganCarrier(model(b, a), 0), {
    delay: 0,
    phase: 0,
  });
});
