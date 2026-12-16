import assert from "node:assert/strict";
import { test } from "node:test";
import { fifthNeutralSweepAllowance } from "../../src/borage/fifth-calyx-neutral-motion/interval.mjs";
import {
  staticMesh as m,
  pose,
  all,
  activity,
  active,
  includedCorners,
  sixthCorners,
  stamenCorners,
  padCorners,
  moved,
  point,
  dot,
  N,
  O,
  R,
  young,
  sixth,
  stamen,
  pads,
  calyx,
  type P,
  type V,
  type T,
} from "./proof.mjs";

type Z = [bigint, bigint, bigint];
type Ratio = [bigint, bigint];
const unit = 2 ** 160;
const d = (a: Z, b: Z): Z => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const prod = (a: Z, b: Z) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vect = (a: Z, b: Z): Z => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const lift = (a: V): Z => [
  BigInt(a[0] * unit),
  BigInt(a[1] * unit),
  BigInt(a[2] * unit),
];
const sign = (a: Ratio, b: Ratio) => a[0] * b[1] - b[0] * a[1];
const zero: Ratio = [0n, 1n],
  one: Ratio = [1n, 1n];
function facet(p: P, t: T, vertex = (i: number) => lift(point(p, i))) {
  const v = t.map(vertex),
    n = vect(d(v[1], v[0]), d(v[2], v[0]));
  assert.ok(
    n.some((a) => a !== 0n),
    "exact facet degenerate",
  );
  const planes = (q: Z) => prod(n, d(q, v[0]));
  let side: Z[] | undefined;
  function halfspaces(q: Z, h: bigint) {
    side ??= v.map((a, j) => vect(n, d(v[(j + 1) % 3], a)));
    return [h, -h, ...side.map((b, i) => prod(b, d(q, v[i])))];
  }
  return { t, v, n, planes, halfspaces };
}
type F = ReturnType<typeof facet>;
function line(a: bigint[], b: bigint[]) {
  let lo = zero,
    hi = one;
  for (const [i, x] of a.entries()) {
    const y = b[i];
    if (x < 0n && y < 0n) return null;
    if (x < 0n) {
      const t: Ratio = [-x, y - x];
      if (sign(t, lo) > 0n) lo = t;
    }
    if (y < 0n) {
      const t: Ratio = [x, x - y];
      if (sign(t, hi) < 0n) hi = t;
    }
  }
  return sign(lo, hi) <= 0n ? { lo, hi } : null;
}
function unshared(a: F, b: F, H: bigint[]) {
  const h = a.v.map((p, i) => b.halfspaces(p, H[i]));
  return a.t.some((i, k) => {
    const j = (k + 1) % 3,
      left = b.t.includes(i),
      right = b.t.includes(a.t[j]);
    if (left && right) return false;
    const x = line(h[k], h[j]);
    return (
      x !== null &&
      !(left && sign(x.hi, zero) === 0n) &&
      !(right && sign(x.lo, one) === 0n)
    );
  });
}
function forbidden(a: F, b: F) {
  const common = a.t.filter((i) => b.t.includes(i));
  if (common.length === 3) return true;
  if (common.length === 2) {
    const q = a.v[a.t.indexOf(common[0])],
      e = d(a.v[a.t.indexOf(common[1])], q),
      l = d(a.v[a.t.findIndex((i) => !common.includes(i))], q),
      r = d(b.v[b.t.findIndex((i) => !common.includes(i))], q),
      p = vect(e, l),
      s = vect(e, r);
    // In noncoplanar planes the only possible common line is the
    // indexed edge. In a common plane allow only opposite halfplanes.
    return vect(p, s).every((x) => x === 0n) && prod(p, s) >= 0n;
  }
  const aH = a.v.map(b.planes),
    bH = b.v.map(a.planes);
  const oneSide = (q: bigint[]) =>
    q.every((x) => x > 0n) || q.every((x) => x < 0n);
  return (
    !(oneSide(aH) || oneSide(bH)) && (unshared(a, b, aH) || unshared(b, a, bH))
  );
}
function strict(a: Z, b: Z, base: F) {
  const p = base.planes(a),
    q = base.planes(b);
  if (p * q >= 0n) return false;
  const x = base.halfspaces(a, p),
    y = base.halfspaces(b, q),
    L = p < 0n ? -p : p,
    R = q < 0n ? -q : q;
  return [2, 3, 4].every((i) => x[i] * R + y[i] * L > 0n);
}
function bounds(a: P, b: P, pad: number) {
  return all
    .map(([i, j, k], f) => {
      const p = 3 * i,
        q = 3 * j,
        r = 3 * k,
        lo: number[] = [],
        hi: number[] = [];
      for (let d = 0; d < 3; d++) {
        lo.push(
          Math.min(a[p + d], a[q + d], a[r + d], b[p + d], b[q + d], b[r + d]) -
            pad,
        );
        hi.push(
          Math.max(a[p + d], a[q + d], a[r + d], b[p + d], b[q + d], b[r + d]) +
            pad,
        );
      }
      return { f, lo, hi };
    })
    .sort((a, b) => a.lo[0] - b.lo[0] || a.f - b.f);
}
type Pair = [number, number];
function foreach(
  box: ReturnType<typeof bounds>,
  filter: boolean,
  emit: (f: number, g: number) => void,
  retired?: (f: number) => void,
) {
  let total = 0;
  for (const [i, a] of box.entries()) {
    for (let j = i + 1; j < box.length; j++) {
      const b = box[j];
      if (a.hi[0] < b.lo[0]) break;
      if (filter && !activity[a.f] && !activity[b.f]) continue;
      if (
        a.hi[1] < b.lo[1] ||
        b.hi[1] < a.lo[1] ||
        a.hi[2] < b.lo[2] ||
        b.hi[2] < a.lo[2]
      )
        continue;
      emit(a.f, b.f);
      total++;
    }
    // No later ordered pair can refer to an expired first face.
    retired?.(a.f);
  }
  return total;
}
function gate(p: P) {
  const cached = new Map<number, F>(),
    points = new Map<number, Z>();
  function vertex(i: number) {
    let v = points.get(i);
    if (!v) {
      v = lift(point(p, i));
      points.set(i, v);
    }
    return v;
  }
  function read(f: number) {
    let o = cached.get(f);
    if (!o) {
      o = facet(p, all[f], vertex);
      cached.set(f, o);
    }
    return o;
  }
  return {
    verify(a: number, b: number) {
      assert.ok(
        !forbidden(read(a), read(b)),
        m.faceIds[a] +
          " and " +
          m.faceIds[b] +
          " have actual forbidden contact",
      );
    },
    expire(f: number) {
      cached.delete(f);
    },
  };
}
test("rational whole-triangle predicate admits indexed edge, rejects real coplanar and piercing controls", () => {
  const p = Float64Array.from([
    0, 0, 0, 4, 0, 0, 0, 4, 0, 0, -1, 0, 1, 1, 0, 1, 1, -1, 1, 1, 1, 0, 0, 0,
    -2, -1, 0,
  ]);
  const a = facet(p, [0, 1, 2]);
  assert.ok(!forbidden(a, facet(p, [0, 3, 1])));
  assert.ok(!forbidden(a, facet(p, [0, 8, 3])));
  for (const b of [
    [1, 0, 4],
    [7, 8, 3],
    [0, 5, 6],
    [2, 1, 0],
    [8, 5, 6],
  ] as T[])
    assert.ok(forbidden(a, facet(p, b)));
});
test("exact complete both encoded endpoints reverify whole-donor contacts, including unchanged static pairs", (t) => {
  for (const j of [0, 32]) {
    const m = pose(j / 32);
    for (const p of [m.referencePosition, m.position]) {
      const n = all.length,
        guard = gate(p),
        total = foreach(bounds(p, p, 0), false, guard.verify, guard.expire);
      assert.ok(total > 600000 && total < 750000);
      t.diagnostic(
        JSON.stringify({
          encoding: p.constructor.name,
          sample: j,
          pairs: (n * (n - 1)) / 2,
          actual: total,
        }),
      );
    }
  }
});
test("closed swept boxes cover every possibly active pair; validate all rigorously at every explicit sample", (t) => {
  const p = pose(0),
    q = pose(1),
    pad = fifthNeutralSweepAllowance;
  const candidates: Pair[] = [],
    classes = [0, 0, 0],
    foreign = { lining: 0, other: 0, young: 0, sixth: 0, stamen: 0, pad: 0 };
  let internal = 0;
  const swept = bounds(p.referencePosition, q.referencePosition, pad);
  foreach(swept, true, (a, b) => {
    candidates.push([a, b]);
    const share = all[a].filter((i) => all[b].includes(i)).length;
    assert.ok(share < 3);
    classes[share]++;
    if (activity[a] && activity[b]) internal++;
    else {
      const owner = m.faceOwners[activity[a] ? b : a];
      if (owner.endsWith("/lining")) foreign.lining++;
      else if (owner.startsWith(young + "/")) foreign.young++;
      else if (owner.startsWith(stamen)) foreign.stamen++;
      else if (owner.startsWith(pads)) foreign.pad++;
      else if (owner.startsWith(sixth)) foreign.sixth++;
      else foreign.other++;
    }
  });
  assert.ok(foreign.lining > 0);
  for (const f of ["young", "stamen", "sixth", "pad"] as const)
    assert.equal(foreign[f], 0);
  assert.ok(
    candidates.length > 0 && candidates.length < 28000,
    "swept verification exceeds configured budget",
  );
  // Independent order-free active-by-all enumeration cross-checks the
  // sorted sweep, so a smaller measured set is not trusted by itself.
  const byFace = swept.slice().sort((a, b) => a.f - b.f);
  let brute = 0,
    considered = 0;
  for (const f of active) {
    const a = byFace[f];
    for (const b of byFace) {
      if (b.f === f || (activity[b.f] && b.f < f)) continue;
      considered++;
      if (
        a.lo[0] <= b.hi[0] &&
        b.lo[0] <= a.hi[0] &&
        a.lo[1] <= b.hi[1] &&
        b.lo[1] <= a.hi[1] &&
        a.lo[2] <= b.hi[2] &&
        b.lo[2] <= a.hi[2]
      )
        brute++;
    }
  }
  assert.equal(
    considered,
    (active.length * (2 * all.length - active.length - 1)) / 2,
  );
  assert.equal(brute, candidates.length);
  // Prove with actual source encodings and both interval endpoints that
  // the included corolla stays below the affected patch and that the sixth
  // stays outside its x slab, rather than excluding owners by name.
  let minH = Infinity,
    maxCorolla = -Infinity,
    maxStamen = -Infinity,
    xLo = Infinity,
    xSix = -Infinity,
    xPad = -Infinity;
  const h = ([x, y, z]: V) => dot([x - O[0], y - O[1], z - O[2]], N) / R;
  for (const r of [p.referencePosition, q.referencePosition]) {
    for (const f of active)
      for (const i of all[f]) {
        const a = point(r, i);
        minH = Math.min(minH, h(a));
        xLo = Math.min(xLo, a[0]);
      }
    for (const i of includedCorners)
      maxCorolla = Math.max(maxCorolla, h(point(r, i)));
    for (const i of stamenCorners)
      maxStamen = Math.max(maxStamen, h(point(r, i)));
    for (const i of sixthCorners) xSix = Math.max(xSix, r[3 * i]);
    for (const i of padCorners) xPad = Math.max(xPad, r[3 * i]);
  }
  const heightPad = (2 * pad * N.reduce((n, c) => n + Math.abs(c), 0)) / R,
    hGap = minH - maxCorolla - heightPad,
    stamenHGap = minH - maxStamen - heightPad,
    xGap = xLo - xSix - 2 * pad,
    padXGap = xLo - xPad - 2 * pad;
  assert.ok(hGap > 1.02 && stamenHGap > 1.3 && xGap > 0.17 && padXGap > 0.17);
  for (let j = 0; j < 33; j++) {
    const model = pose(j / 32);
    for (const p of [model.referencePosition, model.position]) {
      const { verify } = gate(p);
      for (const [a, b] of candidates) verify(a, b);
    }
  }
  t.diagnostic(
    JSON.stringify({
      poses: 33,
      encodings: 2,
      activePairs: (active.length * (2 * all.length - active.length - 1)) / 2,
      candidates: candidates.length,
      classes,
      internal,
      foreign,
      comparisons: 66 * candidates.length,
      pad,
      hGap,
      stamenHGap,
      xGap,
      padXGap,
    }),
  );
});
test("actual calyx-to-lining and reciprocal young lip, pad and stamen piercings fail in both encodings", () => {
  const p = pose(0.375);
  const source = active.find((f) => all[f].every((i) => moved.has(i)))!,
    lining = m.faceOwners.findIndex(
      (s, i) =>
        s === "borage-original/cluster/5/receptacle/lining" &&
        m.faceIds[i].includes("/f/inner/5/"),
    ),
    peer = m.faceOwners.findIndex(
      (s, i) => s.startsWith(sixth) && m.faceIds[i].includes("/f/lip/"),
    ),
    pad = m.faceOwners.findIndex(
      (s, i) => s.startsWith(pads) && m.faceIds[i].includes("/f/crest/"),
    ),
    head = m.faceOwners.findIndex(
      (s, i) => s.startsWith(stamen) && m.faceIds[i].includes("/f/fan/"),
    );
  assert.equal(m.faceOwners[source], calyx);
  assert.ok([lining, peer, pad, head].every((i) => i >= 0));
  for (const v of [p.referencePosition, p.position])
    for (const [f, g] of [
      [source, lining],
      [source, peer],
      [peer, source],
      [source, pad],
      [pad, source],
      [source, head],
      [head, source],
    ]) {
      const a = all[f],
        b = all[g],
        target = facet(v, b);
      assert.ok(
        a.every((i) => !b.includes(i)) && !forbidden(facet(v, a), target),
      );
      const r = v.slice(),
        mid = [0, 1, 2].map((j) => b.reduce((s, i) => s + v[3 * i + j], 0) / 3);
      r.set(
        mid.map((x, j) => x + (x - v[3 * a[0] + j]) * 0.14),
        3 * a[1],
      );
      const inserted = facet(r, a);
      assert.ok(strict(inserted.v[0], inserted.v[1], target));
      assert.ok(forbidden(inserted, target));
    }
});
