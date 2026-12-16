import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFourthMaturePerianth } from "../../src/borage/fourth-mature-perianth/index.mjs";
import {
  buildBorageThirdMatureAndroecium,
  graftThirdMatureAndroecium,
} from "../../src/borage/third-mature-androecium/index.mjs";

const old = buildBorageFourthMaturePerianth();
const specimen = buildBorageThirdMatureAndroecium();
type M = typeof specimen;
const tube = "borage-original/cluster/3/corolla/tube";
const stamen = "borage-original/cluster/3/androecium/stamen/";
const roots = Array.from({ length: 5 }, (_, i) => {
  const j = i * 12;
  return [
    [2, j],
    [2, j - 1],
    [3, j - 1],
    [3, j],
    [3, j + 1],
    [2, j + 1],
  ].map(([s, x]) =>
    old.vertexIds.indexOf(tube + "/v/inner/" + s + "/" + ((60 + x) % 60)),
  );
});
const cutIds = new Set(
  [
    118, 119, 0, 1, 22, 23, 24, 25, 46, 47, 48, 49, 70, 71, 72, 73, 94, 95, 96,
    97,
  ].map((i) => tube + "/f/inner/3/" + i),
);
const idAt = (i: number) => old.faceIds.indexOf(tube + "/f/inner/3/" + i);
const third = specimen.thirdAndroecium.stamens;
const edge = (i: number, j: number) => Math.min(i, j) * 65536 + Math.max(i, j);
const fourth = "borage-original/cluster/4/receptacle";
const upperFirst = "borage-preview/stalk/0/f/upper-original/1/0/a";
const triangleAt = (m: { index: Uint16Array }, f: number) =>
  Array.from(m.index.subarray(3 * f, 3 * f + 3));

function preserves(m: M, prior: typeof old) {
  const v0 = prior.vertexIds.length;
  assert.equal(m.vertexIds.length, v0 + 1535);
  assert.equal(m.faceIds.length, prior.faceIds.length + 3070);
  assert.deepEqual(
    m.referencePosition.subarray(0, 3 * v0),
    prior.referencePosition,
  );
  assert.deepEqual(m.position.subarray(0, 3 * v0), prior.position);
  assert.deepEqual(m.vertexIds.slice(0, v0), prior.vertexIds);
  assert.deepEqual(m.vertexOwners.slice(0, v0), prior.vertexOwners);
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.ok(
    m.index instanceof Uint16Array &&
      m.referencePosition instanceof Float64Array,
  );
  assert.equal(m.vertexOwners.length, m.vertexIds.length);
  assert.equal(m.faceOwners.length, m.faceIds.length);
  assert.equal(m.index.length, m.faceIds.length * 3);
  assert.equal(new Set(m.vertexIds).size, m.vertexIds.length);
  assert.equal(new Set(m.faceIds).size, m.faceIds.length);
  assert.deepEqual(
    m.thirdAndroecium.stamens.map((s) => s.rim),
    roots,
  );
  const reserved = new Set<string>();
  let filled = 0;
  for (let f = 0; f < m.faceIds.length; f++) {
    assert.ok(!cutIds.has(m.faceIds[f]), "an old disk face survived");
    if (f >= prior.faceIds.length || cutIds.has(prior.faceIds[f])) {
      assert.ok(m.faceOwners[f].startsWith(stamen));
      if (f < prior.faceIds.length) filled++;
      continue;
    }
    assert.equal(m.faceIds[f], prior.faceIds[f], "inherited face displaced");
    assert.equal(m.faceOwners[f], prior.faceOwners[f]);
    for (let j = 3 * f; j < 3 * f + 3; j++)
      assert.equal(m.index[j], prior.index[j]);
    if (m.faceIds[f].startsWith(tube + "/f/inner/4/"))
      reserved.add(m.faceIds[f]);
  }
  assert.equal(filled, 20);
  assert.equal(reserved.size, 120);
  const changed = new Set([
    "index",
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
    "referencePosition",
    "position",
  ]);
  for (const key of Object.keys(prior) as (keyof typeof prior)[])
    if (!changed.has(key)) assert.deepEqual(m[key], prior[key]);
}
test("third stamens consume precisely their five inner-wall disks with every other ordinal and byte preserved", () => {
  assert.equal(third.length, 5);
  const before = structuredClone(old);
  const m = graftThirdMatureAndroecium(old);
  assert.deepEqual(old, before);
  preserves(m, old);
  assert.equal(
    specimen.faceIds.length,
    m.faceIds.length,
    "default composer omitted a prior stage",
  );
  assert.deepEqual(m, specimen);
  assert.deepEqual(buildBorageThirdMatureAndroecium(), specimen);
});

test("the canonical successor keeps the actual third cap, empty fourth proof floor, upper anchor and remaining ports", () => {
  assert.ok(
    "fourthPerianth" in specimen,
    "missing actual fourth-perianth composite",
  );
  assert.equal(specimen.thirdGynoecium.stigma.tip, 19656);
  assert.equal(
    specimen.vertexIds[19656],
    "borage-original/cluster/3/gynoecium/stigma/v/tip",
  );
  assert.equal(
    specimen.vertexOwners[19656],
    "borage-original/cluster/3/gynoecium/stigma",
  );
  assert.ok(!("proofFloor" in specimen.thirdPerianth));
  assert.equal(specimen.upperCyme.firstFace, 47608);
  assert.equal(specimen.faceIds[47608], upperFirst);
  assert.deepEqual(
    triangleAt(specimen, 47608),
    triangleAt(old, old.upperCyme.firstFace),
  );
  assert.deepEqual(specimen.ports, old.ports);
  assert.ok(!("fourth" in specimen.ports));
  for (const name of ["terminal", "fifth", "sixth"] as const) {
    assert.equal(specimen.ports[name].rim.length, 24);
    assert.deepEqual(specimen.ports[name], old.ports[name]);
  }
  assert.deepEqual(specimen.fourthPerianth, old.fourthPerianth);
  const { center, rim } = specimen.fourthPerianth.proofFloor;
  assert.equal(center, 21073);
  assert.equal(specimen.vertexIds[center], fourth + "/v/proof-floor-center");
  assert.equal(rim.length, 24);
  for (let k = 0; k < rim.length; k++) {
    const id = fourth + "/f/proof-floor/" + k,
      f = old.faceIds.indexOf(id);
    assert.ok(f >= 0);
    assert.equal(specimen.faceIds[f], id);
    assert.equal(specimen.faceOwners[f], fourth);
    assert.deepEqual(triangleAt(specimen, f), [
      center,
      rim[k],
      rim[(k + 1) % rim.length],
    ]);
  }
});

function swap(m: typeof old, f: number, g: number) {
  for (const a of [m.faceIds, m.faceOwners]) [a[f], a[g]] = [a[g], a[f]];
  for (let j = 0; j < 3; j++)
    [m.index[3 * f + j], m.index[3 * g + j]] = [
      m.index[3 * g + j],
      m.index[3 * f + j],
    ];
}
test("valid face permutations carry the exact disk sites rather than relying on their former ordinals", () => {
  const m = structuredClone(old);
  const f = idAt(25),
    g = m.upperCyme.firstFace;
  swap(m, idAt(118), 0);
  swap(m, f, g);
  m.upperCyme.firstFace = f;
  const result = graftThirdMatureAndroecium(m);
  preserves(result, m);
  assert.deepEqual(result.thirdAndroecium, specimen.thirdAndroecium);
  assert.deepEqual(result.position, specimen.position);
  assert.equal(result.faceIds[result.upperCyme.firstFace], upperFirst);
  const wrong = structuredClone(m);
  swap(wrong, 0, 1);
  [wrong.faceIds[0], wrong.faceIds[1]] = [wrong.faceIds[1], wrong.faceIds[0]];
  assert.throws(() => graftThirdMatureAndroecium(wrong), /third filament/);
});

test("cyclic vertex order changes preserve the same disk; a reflection does not", () => {
  const m = structuredClone(old);
  for (const id of cutIds) {
    const f = m.faceIds.indexOf(id),
      [a, b, c] = triangleAt(m, f);
    m.index.set(f % 2 ? [b, c, a] : [c, a, b], 3 * f);
  }
  preserves(graftThirdMatureAndroecium(m), m);
  assert.deepEqual(graftThirdMatureAndroecium(m), specimen);
  const f = idAt(94),
    [a, b, c] = triangleAt(m, f);
  m.index.set([a, c, b], 3 * f);
  assert.throws(() => graftThirdMatureAndroecium(m), /third filament disk/);
});

test("the graft rejects wrong rim identity, altered exported coordinates, duplicate IDs and a second application", () => {
  const v = roots[0][1],
    f = idAt(118);
  const malformed = (edit: (m: typeof old) => void) => {
    const m = structuredClone(old);
    edit(m);
    assert.throws(() => graftThirdMatureAndroecium(m), /third filament/);
  };
  malformed((m) => {
    m.vertexIds[v] = tube + "/v/inner/2/nope";
  });
  malformed((m) => {
    m.vertexOwners[v] = "wrong";
  });
  malformed((m) => {
    m.position[3 * v + 1] += 0.00001;
  });
  malformed((m) => {
    m.referencePosition[3 * v] += 1e-14;
  });
  malformed((m) => {
    m.faceIds[1] = m.faceIds[f];
  });
  malformed((m) => {
    m.vertexIds[0] = m.vertexIds[v];
  });
  malformed((m) => {
    m.faceOwners[f] = "wrong";
  });
  malformed((m) => {
    m.thirdGynoecium.stigma.tip = v;
  });
  malformed((m) => {
    m.thirdPerianth.mountRim[0]++;
  });
  malformed((m) => {
    m.faceOwners[0] = stamen + "0/filament";
  });
  malformed((m) => {
    m.index[3 * f + 1] = m.index[3 * f];
  });
  assert.throws(() => graftThirdMatureAndroecium(specimen), /third filament/);
});
test("a missing, extra or reversed retained rim mate cannot masquerade as a six-edge root", () => {
  const [x, y] = roots[0];
  const at = old.index.findIndex(
    (v, i) => v === y && old.index[i - (i % 3) + ((i + 1) % 3)] === x,
  );
  assert.ok(at >= 0 && !cutIds.has(old.faceIds[Math.floor(at / 3)]));
  for (const mode of ["missing", "extra", "backwards"]) {
    const m = structuredClone(old);
    const j = at - (at % 3) + ((at + 1) % 3);
    if (mode === "missing") m.index[at] = 0;
    if (mode === "extra") m.index.set([y, x, 2], 0);
    if (mode === "backwards")
      [m.index[at], m.index[j]] = [m.index[j], m.index[at]];
    assert.throws(() => graftThirdMatureAndroecium(m), /third filament/);
  }
});

type V = [number, number, number];
const delta = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length = (p: V) => Math.hypot(...p);
const angle = (a: V, b: V) =>
  (Math.atan2(length(cross(a, b)), dot(a, b)) * 180) / Math.PI;

function topology(m: M, p: Float64Array | Float32Array) {
  const N = p.length / 3,
    F = m.faceIds.length;
  const get = (i: number): V => [
    p[i * 3] - 0.6,
    p[i * 3 + 1] - 0.22,
    p[i * 3 + 2] - 0.24,
  ];
  const sites = new Map<number, number>();
  for (const [k, rim] of roots.entries())
    for (const [j, x] of rim.entries()) sites.set(edge(x, rim[(j + 1) % 6]), k);
  const linked = Array.from({ length: N }, () => new Map<number, number>());
  const edges = new Map<number, number>();
  const normals: V[] = [];
  const count = new Map<string, number>();
  let volume = 0,
    minAngle = 180,
    altitude = Infinity,
    maxTurn = 0,
    maxRoot = 0;
  function branch(f: number) {
    const owner = m.faceOwners[f];
    return owner.startsWith(stamen)
      ? Number(owner.slice(stamen.length).split("/")[0])
      : -1;
  }
  for (let f = 0; f < F; f++) {
    const k = branch(f),
      owner = m.faceOwners[f];
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3));
    assert.ok(new Set(ids).size === 3 && ids.every((i) => i < N));
    const [a, b, c] = ids.map(get);
    const normal = cross(delta(b, a), delta(c, a));
    const area2 = length(normal);
    assert.ok(area2 > 0);
    normals.push(normal);
    volume += dot(a, cross(b, c)) / 6;
    if (k !== -1) {
      const s = m.thirdAndroecium.stamens[k];
      assert.ok(
        s &&
          (owner === s.filamentOwner || owner === s.antherOwner) &&
          m.faceIds[f].startsWith(owner + "/f/"),
        "stamen custody",
      );
      count.set(owner, (count.get(owner) ?? 0) + 1);
      assert.ok(
        ids.every((i) =>
          i < old.vertexIds.length
            ? owner === s.filamentOwner && s.rim.includes(i)
            : m.vertexOwners[i] === s.filamentOwner ||
              m.vertexOwners[i] === s.antherOwner,
        ),
        "alien stamen vertex",
      );
    }
    for (let j = 0; j < 3; j++) {
      const x = ids[j],
        y = ids[(j + 1) % 3],
        z = ids[(j + 2) % 3];
      assert.ok(!linked[x].has(y), "duplicate directed edge");
      linked[x].set(y, z);
      if (k !== -1) {
        const xy = delta(get(y), get(x));
        minAngle = Math.min(minAngle, angle(xy, delta(get(z), get(x))));
        altitude = Math.min(altitude, area2 / length(xy));
      }
      const key = edge(x, y),
        g = edges.get(key);
      if (g === undefined) {
        edges.set(key, f);
        continue;
      }
      const other = branch(g);
      if (k === -1 && other === -1) continue;
      const turn = angle(normal, normals[g]);
      if (k === -1 || other === -1) {
        assert.equal(sites.get(key), Math.max(k, other), "unintended weld");
        sites.delete(key);
        maxRoot = Math.max(maxRoot, turn);
      } else {
        assert.equal(k, other);
        maxTurn = Math.max(maxTurn, turn);
      }
    }
  }
  for (const [i, l] of linked.entries()) {
    assert.ok(l.size >= 3);
    const first = l.keys().next().value!;
    let x = first;
    for (let j = 1; j <= l.size; j++) {
      assert.ok(linked[x]?.has(i), "missing edge mate");
      x = l.get(x)!;
      assert.ok(
        x !== undefined && (x !== first || j === l.size),
        "split vertex link",
      );
    }
    assert.equal(x, first);
  }
  const seen = new Set([0]);
  for (const i of seen) for (const j of linked[i].keys()) seen.add(j);
  assert.equal(sites.size, 0);
  assert.equal(count.size, 10);
  assert.equal(seen.size, N);
  assert.equal(N - edges.size + F, 2);
  assert.ok(volume > 0);
  assert.ok(
    minAngle >= 10 && altitude > 0.003 * 0.0085,
    "sliver: " + JSON.stringify({ minAngle, altitude }),
  );
  assert.ok(
    maxTurn < 80 && maxRoot < 70,
    "fold: " + JSON.stringify({ maxTurn, maxRoot }),
  );
  return {
    v: N,
    e: edges.size,
    f: F,
    volume,
    minAngle,
    altitude,
    maxRoot,
    maxTurn,
  };
}
test("both encodings form one outward cyclic-link shell with thirty literal edges and no folded roots or slivers", (t) => {
  for (const p of [specimen.referencePosition, specimen.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(specimen, p),
      }),
    );
});
test("reversing a weld or changing stamen custody fails against the actual shell", () => {
  const m = structuredClone(specimen);
  const f = idAt(118),
    i = f * 3;
  [m.index[i], m.index[i + 1]] = [m.index[i + 1], m.index[i]];
  assert.throws(
    () => topology(m, m.position),
    /duplicate directed edge|missing edge mate/,
  );
  [m.index[i], m.index[i + 1]] = [m.index[i + 1], m.index[i]];
  m.faceOwners[f] = third[1].filamentOwner;
  assert.throws(() => topology(m, m.position), /stamen custody/);
});
test("opposite but topologically valid diagonal is not the donor at the fifth root", () => {
  const m = structuredClone(old);
  const [a, b, c, d] = roots[4];
  // Replace A47-B47-A48 and A48-B47-B48 by the other diagonal.
  m.index.set([b, d, a], 3 * idAt(94));
  m.index.set([b, c, d], 3 * idAt(95));
  assert.throws(() => graftThirdMatureAndroecium(m), /third filament disk/);
});
test("unrepresentable final indices, malformed buffers and a non-finite prior coordinate fail closed", () => {
  const tooLarge = structuredClone(old);
  const count = 65536 - 1535 + 1;
  tooLarge.position = new Float32Array(count * 3);
  tooLarge.position.set(old.position);
  tooLarge.referencePosition = new Float64Array(count * 3);
  tooLarge.referencePosition.set(old.referencePosition);
  for (let i = old.vertexIds.length; i < count; i++) {
    tooLarge.vertexIds.push("surplus/" + i);
    tooLarge.vertexOwners.push("surplus");
  }
  assert.throws(() => graftThirdMatureAndroecium(tooLarge), /Uint16/);
  const copy = structuredClone(old);
  Object.assign(copy, { position: new Float64Array(old.position) });
  assert.throws(
    () => graftThirdMatureAndroecium(copy),
    /third filament buffers/,
  );
  const nonfinite = structuredClone(old);
  nonfinite.referencePosition[0] = Infinity;
  nonfinite.position[0] = Infinity;
  assert.throws(
    () => graftThirdMatureAndroecium(nonfinite),
    /third filament buffers/,
  );
});
