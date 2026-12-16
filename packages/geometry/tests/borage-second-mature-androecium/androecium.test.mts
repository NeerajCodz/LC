import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageSecondMatureGynoecium } from "../../src/borage/second-mature-gynoecium/index.mjs";
import { buildBorageSecondMatureAndroecium } from "../../src/borage/second-mature-androecium/index.mjs";
import { openSecondFilamentSlots } from "../../src/borage/second-mature-androecium/transplant.mjs";

type M = ReturnType<typeof buildBorageSecondMatureAndroecium>;
type P = Float64Array | Float32Array;
type V = [number, number, number];
const old = buildBorageSecondMatureGynoecium();
const {
  clusters: [, , tip],
  pedicels: [, stem],
} = borageFrames();
const O = tip.position,
  R = stem.endRadius,
  limit = old.faceIds.length - 20,
  oldV = old.vertexIds.length;
const ns = "borage-original/cluster/2/androecium/stamen/",
  tube = "borage-original/cluster/2/corolla/tube";
const removed = new Set(
  [
    0, 1, 118, 119, 22, 23, 24, 25, 46, 47, 48, 49, 70, 71, 72, 73, 94, 95, 96,
    97,
  ].map((i) => 25282 + i),
);
const future = Array.from({ length: 5 }, (_, k) =>
  Array.from({ length: 4 }, (_, i) => 25412 + 24 * k + i),
).flat();
const slots = Array.from({ length: 5 }, (_, k) => {
  const j = 12 * k,
    w = (x: number) => (x + 60) % 60;
  return [
    12655 + j,
    12655 + w(j - 1),
    12715 + w(j - 1),
    12715 + j,
    12715 + w(j + 1),
    12655 + w(j + 1),
  ];
});
const pt = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (v: V) => Math.hypot(...v),
  unit = (v: V) => mul(v, 1 / len(v));
const n = unit(tip.basis[1]),
  h = (p: V) => dot(sub(p, O), n) / R;
const project = (p: V) => sub(sub(p, O), mul(n, h(p) * R));
const r = (p: V) => len(project(p)) / R;
const u = unit(
    project(pt(old.referencePosition, old.secondPerianth.mountRim[0])),
  ),
  v = cross(n, u);
const ray = (t: number) => add(mul(u, Math.cos(t)), mul(v, Math.sin(t)));
const pose = (h: number, r = 0, t = 0) =>
  add(O, mul(add(mul(n, h), mul(ray(t), r)), R));
const center = (p: P, r: number[]) =>
  mul(
    r.reduce<V>((a, i) => add(a, pt(p, i)), [0, 0, 0]),
    1 / r.length,
  );
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);
function ordinal(o: string) {
  return Number(o.split("/stamen/")[1]?.split("/")[0]);
}

function preserve(m: M) {
  assert.deepEqual(
    m.secondAndroecium.stamens.map((s) => s.rim),
    slots,
  );
  for (const k of ["position", "referencePosition"] as const)
    assert.deepEqual(m[k].subarray(0, 3 * oldV), old[k]);
  for (const k of ["vertexIds", "vertexOwners"] as const)
    assert.deepEqual(m[k].slice(0, oldV), old[k]);
  for (const k of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(
      m[k].slice(0, limit),
      old[k].filter((_, i) => !removed.has(i)),
    );
  assert.deepEqual(
    m.index.subarray(0, 3 * limit),
    old.index.filter((_, i) => !removed.has(Math.floor(i / 3))),
  );
  const stale = new Set([...removed].map((i) => old.faceIds[i]));
  assert.ok(
    m.faceIds.every((id) => !stale.has(id)),
    "old filament disk survived",
  );
  for (const f of future) {
    const id = old.faceIds[f];
    assert.equal(old.faceOwners[f], tube);
    assert.ok(id.startsWith(tube + "/f/inner/4/"));
    const g = m.faceIds.indexOf(id);
    assert.ok(g >= 0 && g < limit);
    assert.deepEqual(
      m.index.subarray(3 * g, 3 * g + 3),
      old.index.subarray(3 * f, 3 * f + 3),
    );
    assert.equal(m.faceOwners[g], tube);
  }
  for (const k of [
    "calyx",
    "gynoecium",
    "corolla",
    "androecium",
    "faucalScales",
    "secondPerianth",
    "secondGynoecium",
    "ports",
    "basalLeaf",
    "secondFork",
    "throat",
    "mouth",
    "axisSample",
    "landmarks",
  ] as const)
    assert.deepEqual(m[k], old[k]);
}
test("five literal six-edge roots preserve all original bytes and all future faucal slot faces", () => {
  const m = buildBorageSecondMatureAndroecium();
  preserve(m);
  assert.ok(
    m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageSecondMatureAndroecium(), m);
});
test("guard rejects rotated rim, a reversed disk and any reintroduced original inner wall", () => {
  const a = buildBorageSecondMatureGynoecium();
  a.position[3 * slots[0][0] + 1] += 0.0001;
  assert.throws(() => openSecondFilamentSlots(a), /second filament rim/);
  const b = buildBorageSecondMatureGynoecium(),
    f = 3 * 25282;
  [b.index[f + 1], b.index[f + 2]] = [b.index[f + 2], b.index[f + 1]];
  assert.throws(() => openSecondFilamentSlots(b), /second filament disk/);
  const m = buildBorageSecondMatureAndroecium();
  m.faceIds.push(old.faceIds[25282]);
  m.faceOwners.push(old.faceOwners[25282]);
  assert.throws(() => preserve(m), /old filament disk survived/);
});
function winding(m: M, p: P, q: V) {
  let a = 0;
  for (let f = 0; f < m.index.length; f += 3) {
    const [x, y, z] = Array.from(m.index.subarray(f, f + 3)).map((i) =>
      sub(pt(p, i), q),
    );
    a +=
      2 *
      Math.atan2(
        dot(x, cross(y, z)),
        len(x) * len(y) * len(z) +
          dot(x, y) * len(z) +
          dot(x, z) * len(y) +
          dot(y, z) * len(x),
      );
  }
  return a / (4 * Math.PI);
}
function support(m: M, p: P) {
  const mounted = new Set(slots.flat());
  let minR = Infinity,
    maxHigh = 0,
    maxLow = 0,
    angular = 0;
  for (let f = limit; f < m.faceIds.length; f++) {
    const k = ordinal(m.faceOwners[f]),
      d = ray((2 * Math.PI * k) / 5),
      l = cross(n, d);
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3)),
      q = ids.map((i) => pt(p, i));
    for (const [j, a] of q.entries()) {
      const flat = project(a),
        px = dot(flat, d),
        py = dot(flat, l);
      minR = Math.min(minR, px / R);
      angular = Math.max(
        angular,
        (Math.abs(Math.atan2(py, px)) * 180) / Math.PI,
      );
      assert.ok(
        h(a) >= 0.9,
        "second stamen drops below its allowed axial band",
      );
      if (h(a) >= 1.275) maxHigh = Math.max(maxHigh, r(a));
      else if (!mounted.has(ids[j])) maxLow = Math.max(maxLow, r(a));
      const b = q[(j + 1) % 3],
        ha = h(a),
        hb = h(b);
      if (ha < 1.275 !== hb < 1.275) {
        const s = add(a, mul(sub(b, a), (1.275 - ha) / (hb - ha)));
        maxHigh = Math.max(maxHigh, r(s));
        maxLow = Math.max(maxLow, r(s));
      }
    }
  }
  // These are whole-triangle bounds. Dot support and the angular cone
  // are convex, as is the outside-radius upper bound after height clipping.
  assert.ok(
    minR > 0.605,
    "second androecium invades the inherited true annulus",
  );
  assert.ok(
    maxHigh < 0.78 && maxLow < 0.765,
    "second stamen escapes inner-wall envelope",
  );
  assert.ok(angular < 14, "second stamen enters a reserved alternating wedge");
  return { support: minR, maxHigh, maxLow, angular };
}

function shape(m: M, p: P) {
  const stamens = m.secondAndroecium.stamens;
  assert.equal(stamens.length, 5);
  const heights = [],
    apexR = [],
    widths = [];
  let minSection = Infinity;
  for (const [k, s] of stamens.entries()) {
    const a = (2 * Math.PI * k) / 5,
      d = ray(a),
      l = cross(n, d);
    assert.equal(s.filamentOwner, ns + k + "/filament");
    assert.equal(s.antherOwner, ns + k + "/anther");
    assert.ok(s.filament.length >= 4 && s.anther.length >= 7);
    assert.ok(
      s.filament.flat().every((i) => m.vertexOwners[i] === s.filamentOwner),
    );
    assert.ok(
      s.anther.flat().every((i) => m.vertexOwners[i] === s.antherOwner) &&
        m.vertexOwners[s.apex] === s.antherOwner,
    );
    assert.ok(s.filament[0].every((i) => r(pt(p, i)) <= 0.762));
    const end = pt(p, s.apex),
      aH = h(end),
      aR = r(end);
    heights.push(aH);
    apexR.push(aR);
    assert.ok(
      aH >= 1.94 && aH <= 2.17 && aR >= 0.624 && aR <= 0.662,
      "second anther tip is too long or central",
    );
    assert.ok(aH - h(center(p, s.anther[0])) > 0.65);
    let w = 0;
    for (const row of s.anther) {
      const pts = row.map((i) => pt(p, i)),
        measured = pts.map((p) => dot(project(p), l));
      w = Math.max(w, (Math.max(...measured) - Math.min(...measured)) / R);
      const q = pts.map((x) => sub(x, pts[0]));
      const area =
        len(
          q.reduce<V>(
            (s, p, k) => add(s, cross(p, q[(k + 1) % q.length])),
            [0, 0, 0],
          ),
        ) /
        (2 * R * R);
      minSection = Math.min(minSection, area);
    }
    widths.push(w);
    const witness = center(p, s.anther[Math.floor(s.anther.length / 2)]);
    assert.ok(
      Math.abs(winding(m, p, witness) - 1) < 1e-9,
      "missing anther interior",
    );
    assert.ok(
      Math.abs(winding(m, p, pose(h(witness), r(witness), a + Math.PI / 5))) <
        1e-9,
      "blocked interstamen window",
    );
    assert.ok(
      Math.abs(winding(m, p, pose(1.16, 0.69, a + Math.PI / 5))) < 1e-9,
      "blocked basal window",
    );
    assert.ok(
      Math.abs(winding(m, p, pose(1.18, 0.43, a))) < 1e-9,
      "preserved inner annulus filled",
    );
  }
  const range = (a: number[]) => Math.max(...a) - Math.min(...a);
  assert.ok(
    range(heights) > 0.1 && range(apexR) > 0.021 && range(widths) > 0.012,
    "cloned second stamen profile",
  );
  assert.ok(widths.every((w) => w > 0.104 && w < 0.19));
  assert.ok(minSection > 0.00036, "thin/flattened anther section");
  assert.ok(
    Math.abs(winding(m, p, pose(1.3))) < 1e-9,
    "second axis above stigma blocked",
  );
  assert.ok(
    Math.abs(winding(m, p, pose(1.08, 0.3, 0.4))) < 1e-9,
    "second stigma-side air blocked",
  );
  return { heights, apexR, widths, minSection };
}

function topology(m: M, p: P) {
  const nv = p.length / 3,
    nf = m.index.length / 3;
  assert.equal(m.vertexIds.length, nv);
  assert.equal(m.vertexOwners.length, nv);
  assert.equal(m.faceIds.length, nf);
  assert.equal(m.faceOwners.length, nf);
  assert.equal(new Set(m.vertexIds).size, nv);
  assert.equal(new Set(m.faceIds).size, nf);
  const seams = new Map<string, number>();
  for (const [k, rim] of slots.entries())
    for (const [j, i] of rim.entries())
      seams.set(edge(i, rim[(j + 1) % rim.length]), k);
  const links = Array.from({ length: nv }, () => new Map<number, number>()),
    known = new Set<string>(),
    inc = new Map<string, number>();
  let vol = 0,
    minAngle = 180,
    minAltitude = Infinity;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3)),
      o = m.faceOwners[f];
    assert.ok(new Set(ids).size === 3 && ids.every((i) => i < nv));
    const [a, b, c] = ids.map((i) => sub(pt(p, i), O)),
      area2 = len(cross(sub(b, a), sub(c, a)));
    assert.ok(area2 > 0);
    vol += dot(a, cross(b, c));
    if (f >= limit) {
      const s = m.secondAndroecium.stamens[ordinal(o)];
      assert.ok(
        s &&
          (o === s.filamentOwner || o === s.antherOwner) &&
          m.faceIds[f].startsWith(o + "/f/"),
        "wrong second stamen owner",
      );
      known.add(o);
      assert.ok(
        ids.every((i) =>
          i < oldV
            ? s.rim.includes(i) && o === s.filamentOwner
            : m.vertexOwners[i] === s.antherOwner ||
              m.vertexOwners[i] === s.filamentOwner,
        ),
        "cross-owner stamen index",
      );
    }
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        k = ids[(j + 1) % 3],
        l = ids[(j + 2) % 3],
        e = edge(i, k),
        old = inc.get(e);
      if (f >= limit && old !== undefined && old < limit) {
        assert.equal(seams.get(e), ordinal(o), "wrong inherited root edge");
        seams.delete(e);
      }
      inc.set(e, f);
      assert.ok(!links[i].has(k), "duplicate directed halfedge");
      links[i].set(k, l);
      if (f < limit) continue;
      const x = sub(pt(p, k), pt(p, i)),
        y = sub(pt(p, l), pt(p, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(x, y)), dot(x, y)) * 180) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, area2 / len(x));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let a = start;
    for (let k = 1; k <= link.size; k++) {
      assert.ok(links[a].has(i), "unpaired edge");
      a = link.get(a)!;
      assert.ok(
        a !== undefined && (a !== start || k === link.size),
        "split vertex link",
      );
    }
    assert.equal(a, start);
  }
  const vis = new Set([0]);
  for (const i of vis) for (const j of links[i].keys()) vis.add(j);
  assert.equal(vis.size, nv);
  assert.equal(nv - inc.size + nf, 2);
  assert.equal(known.size, 10);
  assert.equal(seams.size, 0);
  assert.ok(
    vol > 0 && minAngle >= 10 && minAltitude > 0.003 * R,
    "new second androecium sliver: " + minAngle,
  );
  return { v: nv, e: inc.size, f: nf, minAngle, minAltitude, volume: vol / 6 };
}
test("all five differing elongated stamens weld to a single outward shell without obstructing the old air annulus", (t) => {
  const m = buildBorageSecondMatureAndroecium();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...topology(m, p),
        ...support(m, p),
        ...shape(m, p),
      }),
    );
});
test("wrong owner, reversed root and a displaced apex inside the annulus all fail", () => {
  const m = buildBorageSecondMatureAndroecium(),
    p = m.position,
    f = 3 * limit;
  [m.index[f + 1], m.index[f + 2]] = [m.index[f + 2], m.index[f + 1]];
  assert.throws(
    () => topology(m, p),
    /duplicate directed halfedge|unpaired edge/,
  );
  [m.index[f + 1], m.index[f + 2]] = [m.index[f + 2], m.index[f + 1]];
  m.faceOwners[limit] = m.secondAndroecium.stamens[4].filamentOwner;
  assert.throws(() => topology(m, p), /wrong second stamen owner/);
  m.faceOwners[limit] = m.secondAndroecium.stamens[0].filamentOwner;
  const changed = p.slice();
  changed.set(pose(1.92, 0.45), 3 * m.secondAndroecium.stamens[0].apex);
  assert.throws(
    () => support(m, changed),
    /invades the inherited true annulus/,
  );
});
test("equalized actual apex heights fail the nonclone test", () => {
  const m = buildBorageSecondMatureAndroecium(),
    p = m.position.slice();
  for (const { anther, apex } of m.secondAndroecium.stamens) {
    const from = h(center(p, anther[0])),
      to = h(pt(p, apex));
    const scale = (2.06 - from) / (to - from);
    for (const i of [...anther.flat(), apex]) {
      const q = pt(p, i);
      p.set(add(q, mul(n, (h(q) - from) * (scale - 1) * R)), 3 * i);
    }
  }
  assert.throws(() => shape(m, p), /cloned second stamen profile/);
});
