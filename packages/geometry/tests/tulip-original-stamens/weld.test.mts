import assert from "node:assert/strict";
import { test } from "node:test";
import {
  custody,
  topology,
  tri,
  xyz,
  winding,
  dot,
  cross,
  sub,
  type P,
  type Raw,
} from "../tulip-original-rooted/audit.mjs";
import {
  donor,
  build,
  axes,
  stem,
  mount,
  seats,
  rings,
  roof,
  quality,
  type R3,
} from "./fixture.mjs";

const locked = new Set(seats.flat());
test("exact 24 old faceted plugs become six joined stalks, and all unrelated indexes stay unchanged", () => {
  const r = donor(),
    before = structuredClone(r),
    m = build(r);
  assert.equal(r.vertexIds.length, 13829);
  assert.equal(r.faceIds.length, 27654);
  assert.equal(r.head.ports.length, 6);
  for (const p of r.head.ports) {
    const { world, centerR: xx } = axes(r, r.position, p.rim);
    assert.ok(
      Math.abs(winding(r, r.position, world(xx, 0, 0.2161))) < 1e-7,
      "R3 contains no raised stamen",
    );
  }
  assert.equal(m.stamens.length, 6, "R3 only has six flat closure disks");
  assert.equal(m.stage, "stamens-original-R4");
  assert.deepEqual(r, before);
  assert.deepEqual(m.head.ports, []);
  for (const k of [
    "pistil",
    "innerTepals",
    "tepals",
    "root",
    "axis",
    "leaves",
    "units",
    "taxon",
  ] as const)
    assert.deepEqual(m[k], r[k]);
  assert.deepEqual(m.head.shoulder, r.head.shoulder);
  assert.deepEqual(m.head.frame, r.head.frame);
  for (const k of [
    "vertexIds",
    "vertexOwners",
    "position",
    "referencePosition",
  ] as const)
    assert.deepEqual(m[k].slice(0, r[k].length), r[k]);
  const active = new Set(m.faceIds),
    seen = new Map<number, string>();
  let kept = 0;
  for (const [f, id] of r.faceIds.entries()) {
    if (locked.has(f)) {
      assert.ok(!active.has(id) && m.faceOwners[f].startsWith(stem));
      continue;
    }
    assert.equal(m.faceIds[f], id);
    assert.equal(m.faceOwners[f], r.faceOwners[f]);
    assert.deepEqual(tri(m.index, f), tri(r.index, f));
    kept++;
  }
  assert.equal(kept, 27630);
  custody(m);
  for (const [f, id] of m.faceIds.entries()) {
    const q = tri(m.index, f);
    for (const [i, a] of q.entries()) {
      const key = 65536 * a + q[(i + 1) % 3];
      assert.ok(!seen.has(key));
      seen.set(key, id);
    }
  }
  for (const [s, x] of m.stamens.entries()) {
    assert.equal(x.slot, s);
    assert.equal(x.owner, stem + s);
    assert.deepEqual(x.rim, rings[s]);
    assert.deepEqual(
      x.retiredFaceIds,
      seats[s].map((f) => r.faceIds[f]),
    );
    assert.deepEqual(
      x.edges.map((p) => p.retainedFace),
      roof[s].map((f) => r.faceIds[f]),
    );
    const fs = m.faceOwners.flatMap((o, f) => (o === x.owner ? [f] : [])),
      vs = new Set(fs.flatMap((f) => tri(m.index, f)));
    assert.deepEqual(
      new Set([...vs].filter((i) => i < 13829)),
      new Set(rings[s]),
    );
    assert.equal(fs.length, 2 * (vs.size - 6) + 4);
    assert.ok(
      [...vs]
        .filter((i) => i >= 13829)
        .every((i) => m.vertexOwners[i] === x.owner),
    );
    const oldInternal = new Set<number>();
    for (const f of seats[s]) {
      const v = tri(r.index, f);
      for (const [i, a] of v.entries()) {
        const b = v[(i + 1) % 3],
          j = rings[s].indexOf(a),
          next = rings[s][(j + 1) % 6],
          prev = rings[s][(j + 5) % 6];
        if (b === next || b === prev) continue;
        assert.ok(!seen.has(a * 65536 + b));
        oldInternal.add(Math.min(a, b) * 65536 + Math.max(a, b));
      }
    }
    assert.equal(oldInternal.size, 3);
  }
  assert.equal(m.faceIds.length - 27654, 2 * (m.vertexIds.length - 13829));
  const counts = [];
  for (const family of [
    m.stamens,
    [m.pistil],
    m.innerTepals,
    m.tepals,
    m.leaves.map((x) => x.root),
  ]) {
    let n = 0;
    for (const b of family)
      for (const [i, a] of b.rim.entries()) {
        const next = b.rim[(i + 1) % b.rim.length];
        n++;
        assert.equal(seen.get(a * 65536 + next), b.edges[i].insertedFace);
        assert.equal(seen.get(next * 65536 + a), b.edges[i].retainedFace);
      }
    counts.push(n);
  }
  assert.deepEqual(counts, [36, 32, 24, 24, 62]);
  assert.deepEqual(build(), m);
});
function reverse(r: R3) {
  const n = r.vertexIds.length,
    f = r.faceIds.length,
    v = (i: number) => n - 1 - i,
    remap = (a: number[]) => a.map(v),
    rows = (a: number[][]) => a.map(remap);
  for (const k of [
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
  ] as const)
    r[k].reverse();
  for (const p of [r.referencePosition, r.position])
    for (let i = 0; i < Math.floor(n / 2); i++) {
      const j = v(i),
        a = xyz(p, i),
        b = xyz(p, j);
      p.set(a, 3 * j);
      p.set(b, 3 * i);
    }
  r.index = Uint16Array.from({ length: r.index.length }, (_, j) =>
    v(r.index[3 * (f - 1 - Math.floor(j / 3)) + (j % 3)]),
  );
  r.root.center = v(r.root.center);
  for (const l of r.leaves) {
    l.tip = v(l.tip);
    l.root.rim = remap(l.root.rim);
    for (const s of l.sections) s.ring = remap(s.ring);
  }
  for (const a of [...r.tepals, ...r.innerTepals]) {
    a.rim = remap(a.rim);
    a.throat = remap(a.throat);
    a.sections = rows(a.sections);
    a.tip = v(a.tip);
  }
  r.head.shoulder = remap(r.head.shoulder);
  r.head.ports.reverse();
  for (const p of r.head.ports) p.rim = remap(p.rim);
  const p = r.pistil;
  p.rim = remap(p.rim);
  p.collar = remap(p.collar);
  p.ovary.rows = rows(p.ovary.rows);
  p.style.rows = rows(p.style.rows);
  p.stigma.rim = remap(p.stigma.rim);
  p.stigma.capRows = rows(p.stigma.capRows);
  p.stigma.shoulderRows = rows(p.stigma.shoulderRows);
  p.stigma.center = v(p.stigma.center);
  return v;
}
test("valid full reversal preserves incoming ordinals and returned objects own their data", () => {
  const r = donor(),
    v = reverse(r),
    m = build(r);
  assert.equal(m.stamens.length, 6);
  assert.deepEqual(
    m.stamens.map((x) => x.rim),
    rings.map((row) => row.map(v)),
  );
  assert.deepEqual(m.pistil, r.pistil);
  assert.deepEqual(m.leaves, r.leaves);
  assert.deepEqual(m.tepals, r.tepals);
  assert.deepEqual(m.innerTepals, r.innerTepals);
  for (let f = 0; f < 27654; f++)
    if (!locked.has(27653 - f)) {
      assert.equal(m.faceIds[f], r.faceIds[f]);
      assert.deepEqual(tri(m.index, f), tri(r.index, f));
    }
  assert.deepEqual(m.position.subarray(0, r.position.length), r.position);
  assert.deepEqual(
    m.referencePosition.subarray(0, r.referencePosition.length),
    r.referencePosition,
  );
  topology(m, m.position);
  const clone = structuredClone(m);
  r.pistil.collar.pop();
  r.pistil.retiredInteriorVertexIds.pop();
  r.pistil.stigma.capRows[0].pop();
  r.innerTepals[0].sections[0].pop();
  r.head.frame.v.fill(0);
  r.leaves[0].root.rim.pop();
  r.position.fill(0);
  r.referencePosition.fill(0);
  assert.deepEqual(m, clone);
  const first = build(),
    next = structuredClone(first);
  first.stamens[0].filament.rows[0].pop();
  first.pistil.edges[0].insertedFace = "bad";
  first.pistil.stigma.rim.pop();
  first.referencePosition.fill(0);
  assert.deepEqual(build(), next);
});
test("reject a moved or mislabeled closure, fake old organ, wrong paired cast, direction, sparse and masked F64 mutations", () => {
  const g = donor(),
    i = 3 * rings[4][1];
  const tamper: Array<(x: R3) => void> = [
    (x) => {
      x.root.origin[0] = -0;
    },
    (x) => {
      x.head.frame.u[0] = -0;
    },
    (x) => {
      x.head.ports[1].rim.reverse();
    },
    (x) => {
      x.head.ports[1].owner = mount + "2";
    },
    (x) => {
      x.head.ports[1].faces[0] = x.head.ports[2].faces[1];
    },
    (x) => {
      x.head.ports[1].edges[0].retainedFace =
        x.head.ports[0].edges[0].retainedFace;
    },
    (x) => {
      x.index.subarray(seats[1][0] * 3, seats[1][0] * 3 + 3).reverse();
    },
    (x) => {
      x.vertexOwners[rings[2][1]] = mount + "0";
    },
    (x) => {
      delete x.head.ports[0].rim[2];
    },
    (x) => {
      delete x.vertexIds[64];
    },
    (x) => {
      x.faceIds[90] = x.faceIds[91];
    },
    (x) => {
      x.vertexIds[124] = x.vertexIds[129];
    },
    (x) => {
      x.pistil.retiredInteriorVertexIds[0] = x.vertexIds[2722];
    },
    (x) => {
      x.pistil.stigma.center = x.pistil.stigma.rim[0];
    },
    (x) => {
      delete x.pistil.ovary.rows[0];
    },
    (x) => {
      x.tepals[0].throat[1] = x.tepals[1].throat[1];
    },
    (x) => {
      x.position[i] = Math.fround(x.position[i] + 0.000001);
    },
    (x) => {
      new BigUint64Array(x.referencePosition.buffer)[i]++;
      assert.equal(Math.fround(x.referencePosition[i]), x.position[i]);
    },
  ];
  for (const mutate of tamper) {
    const x = structuredClone(g);
    mutate(x);
    assert.throws(() => build(x), /carrier/);
  }
  assert.throws(() => build(null as unknown as R3), /carrier/);
});
function volume(g: Raw, p: P, faces: number[], o: [number, number, number]) {
  return faces.reduce((sum, f) => {
    const [a, b, c] = tri(g.index, f).map((i) => sub(xyz(p, i), o));
    return sum + dot(a, cross(b, c)) / 6;
  }, 0);
}
test("both typed shells closed, rooted, outward and meet every new quality and volume floor", (t) => {
  const m = build(),
    r = donor();
  assert.equal(m.stamens.length, 6);
  for (const enc of ["referencePosition", "position"] as const) {
    const p = m[enc],
      { summary } = topology(m, p),
      fresh = quality(m, p);
    const gained = m.stamens.map((s, i) => {
      const a = m.faceOwners.flatMap((o, f) => (s.owner === o ? [f] : []));
      const total =
        volume(m, p, a, m.head.frame.p) -
        volume(r, r[enc], seats[i], m.head.frame.p);
      assert.ok(total > 0.00004, "insufficient graft volume");
      return total;
    });
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...summary,
        fresh,
        gained,
      }),
    );
  }
});
test("actual cap, split root and sharp nip are rejected", () => {
  const m = build(),
    r = donor();
  assert.equal(m.stamens.length, 6);
  const over = structuredClone(m),
    f = seats[3][0],
    s = m.stamens[3],
    use = m.faceIds.indexOf(s.edges[0].insertedFace);
  over.index = Uint16Array.from([...m.index, ...tri(r.index, f)]);
  over.faceIds.push(r.faceIds[f]);
  over.faceOwners.push(r.faceOwners[f]);
  const slot = s.rim[0],
    k = m.vertexIds.length,
    j = m.faceOwners.findLastIndex((o) => o === s.owner),
    [a, b, c] = tri(m.index, j);
  for (const p of [m.referencePosition, m.position]) {
    assert.throws(() => topology(over, p), /same-direction edge|opposite mate/);
    const detached = structuredClone(m);
    const expanded = new (
      p instanceof Float64Array ? Float64Array : Float32Array
    )(p.length + 3);
    expanded.set(p);
    expanded.set(xyz(p, slot), p.length);
    detached.vertexIds.push(s.owner + "/fake");
    detached.vertexOwners.push(s.owner);
    detached.index[3 * use + tri(m.index, use).indexOf(slot)] = k;
    assert.throws(
      () => topology(detached, expanded),
      /open raw edge|noncyclic/,
    );
    const acute = p.slice(),
      u = xyz(p, b),
      v = xyz(p, c);
    acute.set(
      u.map((i, k) => i + 0.001 * (v[k] - i)),
      3 * a,
    );
    assert.throws(() => quality(m, acute), /stamen quality/);
  }
});
