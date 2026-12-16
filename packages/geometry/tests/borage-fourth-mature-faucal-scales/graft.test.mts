import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageThirdMatureFaucalScales } from "../../src/borage/third-mature-faucal-scales/index.mjs";
import { buildBorageFourthMatureAndroecium } from "../../src/borage/fourth-mature-androecium/index.mjs";
import {
  buildBorageFourthMatureFaucalScales,
  graftFourthMatureFaucalScales,
} from "../../src/borage/fourth-mature-faucal-scales/index.mjs";

const donor = buildBorageFourthMatureAndroecium();
const m = buildBorageFourthMatureFaucalScales();
type Donor = typeof donor;
type Model = typeof m;
type V = [number, number, number];
type P = Float64Array | Float32Array;
const fourth = "borage-original/cluster/4/",
  third = "borage-original/cluster/3/",
  tube = fourth + "corolla/tube",
  prefix = fourth + "corolla/faucal-scale/";
const upper = "borage-preview/stalk/0/f/upper-original/1/0/a";
const at = (x: { index: Uint16Array }, f: number) =>
  Array.from(x.index.subarray(3 * f, 3 * f + 3));
const cuts = new Map(
  Array.from({ length: 5 }, (_, k) =>
    Array.from(
      { length: 4 },
      (_, j) => [tube + "/f/inner/5/" + (14 + 32 * k + j), [k, j]] as const,
    ),
  ).flat(),
);
const entries = [...cuts.keys()];
const slot = (k: number, j: number) =>
  donor.faceIds.indexOf(entries[k * 4 + j]);
const roots = Array.from({ length: 5 }, (_, k) => {
  const j = 8 + 16 * k;
  return [
    [4, j],
    [4, j - 1],
    [5, j - 1],
    [5, j],
    [5, j + 1],
    [4, j + 1],
  ].map(([r, x]) => donor.vertexIds.indexOf(tube + "/v/inner/" + r + "/" + x));
});
function preserve(next: Model, prior: Donor) {
  const n = prior.vertexIds.length,
    f0 = prior.faceIds.length;
  assert.equal(next.vertexIds.length, n + 955);
  assert.equal(next.faceIds.length, f0 + 1910);
  assert.deepEqual(
    next.referencePosition.subarray(0, 3 * n),
    prior.referencePosition,
  );
  assert.deepEqual(next.position.subarray(0, 3 * n), prior.position);
  assert.deepEqual(next.position, new Float32Array(next.referencePosition));
  assert.deepEqual(next.vertexIds.slice(0, n), prior.vertexIds);
  assert.deepEqual(next.vertexOwners.slice(0, n), prior.vertexOwners);
  assert.equal(next.vertexIds.length, next.vertexOwners.length);
  assert.equal(next.faceIds.length, next.faceOwners.length);
  assert.equal(next.index.length, 3 * next.faceIds.length);
  assert.equal(new Set(next.vertexIds).size, next.vertexIds.length);
  assert.equal(new Set(next.faceIds).size, next.faceIds.length);
  const mutable = new Set([
    "index",
    "position",
    "referencePosition",
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
  ]);
  for (const k of Object.keys(prior) as (keyof Donor)[])
    if (!mutable.has(k)) assert.deepEqual(next[k], prior[k], k);
  let removed = 0,
    row4 = 0,
    row5 = 0,
    fourthStamen = 0,
    thirdStamen = 0,
    thirdFlaps = 0;
  for (const [f, id] of prior.faceIds.entries()) {
    const sample = cuts.get(id);
    if (sample) {
      const [k, j] = sample;
      assert.equal(next.faceOwners[f], prefix + k);
      assert.equal(next.faceIds[f], prefix + k + "/f/top/1/" + j);
      removed++;
      continue;
    }
    assert.equal(next.faceIds[f], id);
    assert.equal(next.faceOwners[f], prior.faceOwners[f]);
    for (let j = 0; j < 3; j++)
      assert.equal(next.index[3 * f + j], prior.index[3 * f + j]);
    if (id.startsWith(tube + "/f/inner/4/")) row4++;
    if (id.startsWith(tube + "/f/inner/5/")) row5++;
    if (id.startsWith(fourth + "androecium/stamen/")) fourthStamen++;
    if (id.startsWith(third + "androecium/stamen/")) thirdStamen++;
    if (id.startsWith(third + "corolla/faucal-scale/")) thirdFlaps++;
  }
  assert.ok(next.faceIds.slice(f0).every((id) => id.startsWith(prefix)));
  assert.ok(!next.faceIds.some((id) => cuts.has(id)));
  assert.deepEqual(
    { removed, row4, row5, fourthStamen, thirdStamen, thirdFlaps },
    {
      removed: 20,
      row4: 160,
      row5: 140,
      fourthStamen: 3690,
      thirdStamen: 3090,
      thirdFlaps: 1670,
    },
  );
  assert.deepEqual(
    next.fourthFaucalScales.map((s) => s.rim),
    roots,
  );
}
test("only the twenty named row-five wall slots change; every earlier feature and port is preserved", () => {
  const lock = structuredClone(donor);
  const x = graftFourthMatureFaucalScales(donor);
  assert.deepEqual(donor, lock);
  preserve(x, lock);
  assert.equal(m.faceIds.length, x.faceIds.length);
  assert.deepEqual(m, x);
  assert.ok(m.index instanceof Uint16Array);
  assert.equal(m.upperCyme.firstFace, 47608);
  assert.equal(m.faceIds[m.upperCyme.firstFace], upper);
  assert.equal(m.thirdGynoecium.stigma.tip, 19656);
  assert.equal(m.fourthGynoecium.stigma.tip, 21073);
  assert.deepEqual(m.ports, donor.ports);
  assert.ok(m.ports.fifth.rim.length === 24 && m.ports.sixth.rim.length === 24);
});
test("five explicit thick mantles share each true three-point root and two actual lip corners", () => {
  assert.equal(m.fourthFaucalScales.length, 5);
  for (const [k, s] of m.fourthFaucalScales.entries()) {
    const owner = prefix + k;
    assert.equal(s.owner, owner);
    assert.deepEqual(s.top[0], roots[k].slice(2, 5));
    assert.deepEqual(s.back[0], [roots[k][1], roots[k][0], roots[k][5]]);
    assert.equal(s.top.length, 11);
    assert.equal(s.back.length, 11);
    assert.ok(
      [...s.top.slice(1), ...s.back.slice(1)].every((row) => row.length === 9),
    );
    const { left, right, lip } = s.rail;
    assert.equal(left.length, 2);
    assert.equal(right.length, 2);
    assert.equal(lip.length, 9);
    assert.equal(lip[0], left[1]);
    assert.equal(lip[8], right[1]);
    const v = new Set([
      ...s.top.slice(1).flat(),
      ...s.back.slice(1).flat(),
      ...left,
      ...right,
      ...lip,
    ]);
    assert.equal(v.size, 191);
    assert.ok(
      [...v].every(
        (i) =>
          m.vertexOwners[i] === owner &&
          m.vertexIds[i].startsWith(owner + "/v/"),
      ),
    );
    const f = m.faceOwners.flatMap((id, f) => (id === owner ? [f] : []));
    assert.equal(f.length, 386);
    assert.ok(
      f.every(
        (i) =>
          m.faceIds[i].startsWith(owner + "/f/") &&
          !at(m, i).every((j) => s.rim.includes(j)),
      ),
    );
  }
});
function swap(x: Donor, f: number, g: number) {
  const a = at(x, f),
    b = at(x, g);
  for (const t of [x.faceIds, x.faceOwners]) [t[f], t[g]] = [t[g], t[f]];
  x.index.set(b, 3 * f);
  x.index.set(a, 3 * g);
}
test("honest ordinal relocation and cyclic changes do not alter the welded result", () => {
  const x = structuredClone(donor),
    u = x.upperCyme.firstFace,
    d = slot(1, 1);
  swap(x, u, d);
  x.upperCyme.firstFace = d;
  swap(x, slot(2, 2), x.faceIds.length - 1);
  for (const id of entries) {
    const f = x.faceIds.indexOf(id),
      [a, b, c] = at(x, f);
    x.index.set(f % 2 ? [b, c, a] : [c, a, b], 3 * f);
  }
  const y = graftFourthMatureFaucalScales(x);
  preserve(y, x);
  assert.deepEqual(y.position, m.position);
  assert.deepEqual(y.fourthFaucalScales, m.fourthFaucalScales);
  assert.equal(y.faceIds[y.upperCyme.firstFace], upper);
  const f = x.faceIds.indexOf(entries[13]),
    [a, b, c] = at(x, f);
  x.index.set([a, c, b], 3 * f);
  assert.throws(() => graftFourthMatureFaucalScales(x), /faucal.*disk/i);
});
test("the wrong diagonal, a blacked-out slot, and a hidden old stamen fan fail before geometry", () => {
  const x = structuredClone(donor),
    [a, b, c, d] = roots[3];
  x.index.set([b, c, a], 3 * slot(3, 0));
  x.index.set([a, c, d], 3 * slot(3, 1));
  assert.throws(() => graftFourthMatureFaucalScales(x), /faucal.*disk/i);
  const y = structuredClone(donor);
  y.faceIds[slot(4, 3)] += "/stale";
  assert.throws(() => graftFourthMatureFaucalScales(y), /faucal.*disk/i);
  const pre = buildBorageThirdMatureFaucalScales();
  assert.throws(
    () =>
      graftFourthMatureFaucalScales({
        ...pre,
        fourthAndroecium: donor.fourthAndroecium,
      }),
    /faucal.*stamen/i,
  );
});
test("bad owners, duplicate IDs, stale phase, precision corruption or wrong reproductive anchors are rejected", () => {
  const f = slot(0, 2),
    v = roots[0][2];
  const reject = (change: (m: Donor) => void, error: RegExp) => {
    const x = structuredClone(donor);
    change(x);
    assert.throws(() => graftFourthMatureFaucalScales(x), error);
  };
  reject((x) => {
    x.faceOwners[f] = "unknown";
  }, /faucal.*disk/i);
  reject((x) => {
    x.faceIds[0] = x.faceIds[f];
  }, /faucal.*identity/i);
  reject((x) => {
    x.vertexIds[0] = x.vertexIds[v];
  }, /faucal.*identity/i);
  reject((x) => {
    x.vertexIds[v] += "/none";
  }, /faucal.*rim/i);
  reject((x) => {
    x.vertexOwners[v] = "unknown";
  }, /faucal.*rim/i);
  reject((x) => {
    x.fourthPerianth.mountRim[0] = x.fourthPerianth.mountRim[2];
  }, /faucal.*frame/i);
  reject((x) => {
    x.position[v * 3] += 0.00001;
  }, /faucal.*buffers/i);
  reject((x) => {
    x.referencePosition[v * 3] += 1e-13;
  }, /faucal.*rim/i);
  reject((x) => {
    x.referencePosition[0] = NaN;
    x.position[0] = NaN;
  }, /faucal.*buffers/i);
  reject((x) => {
    x.fourthGynoecium.stigma.tip = v;
  }, /faucal.*stigma/i);
  reject((x) => {
    x.fourthAndroecium.stamens[0].apex = v;
  }, /faucal.*stamen/i);
  reject((x) => {
    x.fourthAndroecium.stamens[1].rim[2] = v;
  }, /faucal.*stamen/i);
  reject((x) => {
    x.upperCyme.firstFace = f;
  }, /faucal.*upper/i);
  assert.throws(() => graftFourthMatureFaucalScales(m), /faucal.*identity/i);
});
test("all ten petal-top mates stay exact and reversed or counterfeit mates fail", () => {
  let found = 0;
  for (let k = 0; k < 5; k++)
    for (const j of [4, 6]) {
      const owner = fourth + "corolla/petal/" + k,
        id = owner + "/f/top/1/" + j;
      const f = donor.faceIds.indexOf(id);
      assert.ok(f >= 0);
      assert.equal(m.faceIds[f], id);
      assert.equal(m.faceOwners[f], owner);
      assert.deepEqual(at(m, f), at(donor, f));
      found++;
    }
  assert.equal(found, 10);
  const f = donor.faceIds.indexOf(fourth + "corolla/petal/1/f/top/1/4");
  const x = structuredClone(donor),
    [a, b, c] = at(x, f);
  x.index.set([a, c, b], 3 * f);
  assert.throws(() => graftFourthMatureFaucalScales(x), /faucal.*mate/i);
  x.index.set([a, b, c], 3 * f);
  x.faceOwners[f] = tube;
  assert.throws(() => graftFourthMatureFaucalScales(x), /faucal.*mate/i);
  x.faceOwners[f] = donor.faceOwners[f];
  x.faceIds[f] += "/fake";
  assert.throws(() => graftFourthMatureFaucalScales(x), /faucal.*mate/i);
});
test("no new indices can wrap on emission", () => {
  const x = structuredClone(donor),
    n = 65536 - 955 + 1;
  const a = new Float32Array(3 * n),
    b = new Float64Array(3 * n);
  a.set(x.position);
  b.set(x.referencePosition);
  x.position = a;
  x.referencePosition = b;
  for (let i = x.vertexIds.length; i < n; i++) {
    x.vertexIds.push("unused/v/" + i);
    x.vertexOwners.push("unused");
  }
  assert.throws(() => graftFourthMatureFaucalScales(x), /Uint16/);
});

const O: V = [0.64, 0.09, -0.18],
  N: V = [0.64, -0.48, -0.6],
  R = 0.0085;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const sum = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (x: V) => Math.hypot(...x);
const angle = (a: V, b: V) =>
  (Math.atan2(norm(cross(a, b)), dot(a, b)) * 180) / Math.PI;
const edge = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b);
const pAt = (p: P, i: number) => sub([p[3 * i], p[3 * i + 1], p[3 * i + 2]], O);
const fan = (links: Map<number, number>[], active: Set<number>) => {
  for (const i of active) {
    const row = links[i];
    assert.ok(row.size >= 3);
    const first = row.keys().next().value!;
    let j = first;
    for (let k = 1; k <= row.size; k++) {
      assert.ok(links[j].has(i), "unpaired half-edge");
      j = row.get(j)!;
      assert.ok(
        j !== undefined && (j !== first || k === row.size),
        "split vertex link",
      );
    }
    assert.equal(j, first);
  }
  const seen = new Set([active.keys().next().value!]);
  for (const i of seen) for (const j of links[i].keys()) seen.add(j);
  assert.equal(seen.size, active.size);
};
function shell(x: Model, p: P) {
  const nv = x.vertexIds.length,
    nf = x.faceIds.length;
  const links = Array.from({ length: nv }, () => new Map<number, number>()),
    edges = new Map<number, number>(),
    normals: V[] = [],
    seams = new Map<number, string>();
  const per = new Map<string, number>();
  let volume = 0,
    minAngle = 180,
    minAltitude = Infinity,
    root = 0,
    side = 0,
    skin = 0;
  for (const s of x.fourthFaucalScales)
    for (const [j, v] of s.rim.entries())
      seams.set(edge(v, s.rim[(j + 1) % 6]), s.owner);
  for (let f = 0; f < nf; f++) {
    const ids = at(x, f),
      own = x.faceOwners[f],
      add = own.startsWith(prefix);
    assert.ok(
      new Set(ids).size === 3 && ids.every((i) => i < nv),
      "invalid triangle",
    );
    const [a, b, c] = ids.map((i) => pAt(p, i)),
      w = cross(sub(b, a), sub(c, a)),
      area = norm(w);
    assert.ok(
      area > 0 && Number.isFinite(area),
      "nonfinite or degenerate triangle",
    );
    normals.push(w);
    volume += dot(a, cross(b, c)) / 6;
    if (add) {
      const k = Number(own.slice(prefix.length)),
        s = x.fourthFaucalScales[k];
      assert.ok(
        s && s.owner === own && x.faceIds[f].startsWith(own + "/f/"),
        "wrong cup custody",
      );
      assert.ok(
        ids.every((i) => x.vertexOwners[i] === own || s.rim.includes(i)),
        "foreign cup vertex",
      );
      per.set(own, (per.get(own) ?? 0) + 1);
    }
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        k = ids[(j + 1) % 3],
        l = ids[(j + 2) % 3],
        key = edge(i, k);
      assert.ok(!links[i].has(k), "duplicate half-edge");
      links[i].set(k, l);
      if (add) {
        const q = sub(pAt(p, k), pAt(p, i));
        minAngle = Math.min(minAngle, angle(q, sub(pAt(p, l), pAt(p, i))));
        minAltitude = Math.min(minAltitude, area / norm(q));
      }
      const other = edges.get(key);
      if (other === undefined) {
        edges.set(key, f);
        continue;
      }
      const own2 = x.faceOwners[other],
        add2 = own2.startsWith(prefix);
      if (!add && !add2) continue;
      const turn = angle(w, normals[other]);
      if (add !== add2) {
        assert.equal(seams.get(key), add ? own : own2, "unplanned root mate");
        seams.delete(key);
        root = Math.max(root, turn);
      } else {
        assert.equal(own, own2, "joined two independent cups");
        if (
          x.faceIds[f].includes("/f/side/") ||
          x.faceIds[other].includes("/f/side/")
        )
          side = Math.max(side, turn);
        else skin = Math.max(skin, turn);
      }
    }
  }
  fan(links, new Set(Array.from({ length: nv }, (_, i) => i)));
  assert.equal(seams.size, 0);
  assert.equal(per.size, 5);
  assert.ok([...per.values()].every((c) => c === 386));
  assert.equal(nv - edges.size + nf, 2);
  assert.ok(volume > 0);
  return {
    v: nv,
    e: edges.size,
    f: nf,
    volume,
    minAngle,
    minAltitude,
    root,
    side,
    skin,
  };
}
function accept(x: ReturnType<typeof shell>) {
  assert.ok(
    x.root < 100 && x.side < 120 && x.skin < 95,
    "unintended fourth fold: " + JSON.stringify(x),
  );
  assert.ok(
    x.minAngle >= 10 && x.minAltitude > 0.003 * R,
    "fourth sliver: " + JSON.stringify(x),
  );
}
test("both actual encodings have a single outward shell with thirty welds and no unintended tight skin fold", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const q = shell(m, p);
    accept(q);
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...q }));
  }
});
test("a steeper proximal hood with untouched indices is rejected by the fold test", () => {
  for (const p of [m.referencePosition, m.position]) {
    const x = p.slice();
    for (const s of m.fourthFaucalScales) {
      for (const i of [...s.top[2], ...s.back[2]])
        x.set(addAxis(p, i, 0.027), i * 3);
    }
    assert.throws(() => accept(shell(m, x)), /unintended fourth fold/);
  }
});
function addAxis(p: P, i: number, h: number) {
  return sum(sum(pAt(p, i), O), mul(N, R * h));
}

function delta(p: P) {
  let total = 0,
    mean = [0, 0, 0] as V;
  const volumes: number[] = [];
  for (const [k, s] of m.fourthFaucalScales.entries()) {
    const ring = m.faceOwners.flatMap((owner, i) =>
      owner === s.owner ? [at(m, i)] : [],
    );
    for (let j = 0; j < 4; j++) {
      const [a, b, c] = at(donor, slot(k, j));
      ring.push([a, c, b]);
    }
    const active = new Set(ring.flat()),
      links = Array.from(
        { length: m.vertexIds.length },
        () => new Map<number, number>(),
      );
    const edges = new Set<number>();
    let v = 0,
      cx: V = [0, 0, 0];
    for (const [a, b, c] of ring) {
      for (const [i, j, h] of [
        [a, b, c],
        [b, c, a],
        [c, a, b],
      ]) {
        assert.ok(!links[i].has(j));
        links[i].set(j, h);
        edges.add(edge(i, j));
      }
      const aa = pAt(p, a),
        bb = pAt(p, b),
        cc = pAt(p, c),
        w = dot(aa, cross(bb, cc)) / 6;
      v += w;
      cx = sum(cx, mul(sum(sum(aa, bb), cc), w / 4));
    }
    fan(links, active);
    assert.equal(active.size, 197);
    assert.equal(edges.size, 585);
    assert.equal(ring.length, 390);
    assert.ok(v > 0, "negative added cup tissue");
    volumes.push(v);
    total += v;
    mean = sum(mean, cx);
  }
  const q = mul(mean, 1 / (total * R)),
    radial = norm(sub(q, mul(N, dot(q, N))));
  assert.ok(radial < 0.015, "new tissue shifted its centered balance");
  return { volumes, centerRadialR: radial };
}
test("all five individual material additions are separate positive volumes with a balanced center", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...delta(p) }));
});
