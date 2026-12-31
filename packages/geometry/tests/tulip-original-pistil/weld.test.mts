import assert from "node:assert/strict";
import { test } from "node:test";
import {
  custody,
  topology,
  tri,
  xyz,
  sub,
  dot,
  cross,
  winding,
  type P,
  type Raw,
} from "../tulip-original-rooted/audit.mjs";
import {
  build,
  donor,
  basis,
  quality,
  own,
  rim,
  retained,
  cuts,
  frees,
  ovaryMount,
  stamenSites,
  type R2,
} from "./fixture.mjs";

test("the real central seal, and only that seal, becomes an attached pistil", () => {
  const before = donor(),
    snap = structuredClone(before),
    m = build(before);
  assert.equal(before.vertexIds.length, 12243);
  assert.equal(before.faceIds.length, 24482);
  assert.equal(before.faceOwners.filter((o) => o === ovaryMount).length, 160);
  assert.equal(before.faceOwners.filter((o) => o === own).length, 0);
  assert.ok(
    Math.abs(
      winding(before, before.position, basis(before).world(0, 0, 0.2167)),
    ) < 1e-7,
    "R2 has no axial tissue above seal",
  );
  assert.ok(m.pistil, "R2 seal has no real pistil geometry");
  assert.equal(m.stage, "pistil-original-R3");
  assert.deepEqual(before, snap);
  assert.deepEqual(
    m.head.ports,
    before.head.ports.filter((p) => p.role === "stamen"),
  );
  assert.equal(m.head.ports.length, 6);
  assert.equal(m.head.ports.flatMap((p) => p.faces).length, 24);
  for (const key of [
    "root",
    "axis",
    "leaves",
    "tepals",
    "innerTepals",
    "units",
    "taxon",
  ] as const)
    assert.deepEqual(m[key], before[key]);
  assert.deepEqual(m.head.frame, before.head.frame);
  assert.deepEqual(m.head.shoulder, before.head.shoulder);
  const pointSet = new Set(frees),
    faceSet = new Set(cuts),
    retiredOldId = new Set(frees.map((i) => before.vertexIds[i]));
  for (const [i, id] of before.vertexIds.entries()) {
    if (pointSet.has(i)) {
      assert.equal(m.vertexOwners[i], own);
      assert.notEqual(m.vertexIds[i], id);
      continue;
    }
    assert.equal(m.vertexIds[i], id);
    assert.equal(m.vertexOwners[i], before.vertexOwners[i]);
    for (const k of ["position", "referencePosition"] as const)
      for (let d = 0; d < 3; d++)
        assert.ok(Object.is(m[k][3 * i + d], before[k][3 * i + d]));
  }
  assert.ok(m.vertexIds.every((id) => !retiredOldId.has(id)));
  const allNewF = m.faceOwners.flatMap((next, i) => (next === own ? [i] : []));
  for (const [f, id] of before.faceIds.entries()) {
    if (faceSet.has(f)) {
      assert.equal(m.faceOwners[f], own);
      continue;
    }
    assert.equal(m.faceIds[f], id);
    assert.equal(m.faceOwners[f], before.faceOwners[f]);
    assert.deepEqual(tri(m.index, f), tri(before.index, f));
  }
  assert.ok(m.faceOwners.every((a) => a !== ovaryMount));
  const usedNew = new Set(allNewF.flatMap((f) => tri(m.index, f))),
    k = m.vertexOwners.filter((o) => o === own).length;
  assert.ok(k >= 65);
  assert.equal(m.vertexIds.length, 12178 + k);
  assert.equal(m.faceIds.length, 24322 + 2 * k + 30);
  assert.equal(allNewF.length, 2 * k + 30);
  assert.equal(usedNew.size, k + 32);
  assert.deepEqual(
    new Set([...usedNew].filter((i) => m.vertexOwners[i] !== own)),
    new Set(rim),
  );
  const beforeEdges = new Set<number>();
  for (const f of cuts) {
    const ids = tri(before.index, f);
    for (const [i, a] of ids.entries()) {
      const b = ids[(i + 1) % 3];
      beforeEdges.add(Math.min(a, b) * 65536 + Math.max(a, b));
    }
  }
  assert.equal(beforeEdges.size, 256);
  // Retired *identities* rather than old numeric edges: recycled slots can
  // now support entirely different, legitimately new edges.
  assert.equal(m.pistil.owner, own);
  assert.deepEqual(m.pistil.rim, rim);
  assert.deepEqual(
    m.pistil.retiredInteriorVertexIds,
    frees.map((i) => before.vertexIds[i]),
  );
  assert.deepEqual(
    m.pistil.retiredFaceIds,
    cuts.map((i) => before.faceIds[i]),
  );
  assert.deepEqual(
    m.pistil.edges.map((e) => e.retainedFace),
    retained.map((i) => before.faceIds[i]),
  );
  for (const [i, p] of m.head.ports.entries())
    assert.deepEqual(
      p.faces,
      m.faceIds.slice(stamenSites[i], stamenSites[i] + 4),
    );
  const uses = new Map<number, string>();
  for (const [f, id] of m.faceIds.entries()) {
    const v = tri(m.index, f);
    for (const [j, a] of v.entries()) {
      const key = a * 65536 + v[(j + 1) % 3];
      assert.ok(!uses.has(key));
      uses.set(key, id);
    }
  }
  const counts = [];
  for (const family of [
    [m.pistil],
    m.head.ports,
    m.innerTepals,
    m.tepals,
    m.leaves.map((x) => x.root),
  ]) {
    let n = 0;
    for (const { rim, edges } of family)
      for (const [i, a] of rim.entries()) {
        const b = rim[(i + 1) % rim.length];
        assert.equal(uses.get(a * 65536 + b), edges[i].insertedFace);
        assert.equal(uses.get(b * 65536 + a), edges[i].retainedFace);
        n++;
      }
    counts.push(n);
  }
  assert.deepEqual(counts, [32, 36, 24, 24, 62]);
  custody(m);
  assert.deepEqual(build(), m);
});
function reverse(r: R2) {
  const n = r.vertexIds.length,
    f = r.faceIds.length,
    index = (a: number) => n - 1 - a;
  for (const k of [
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
  ] as const)
    r[k].reverse();
  for (const p of [r.referencePosition, r.position])
    for (let i = 0; i < Math.floor(n / 2); i++) {
      const j = index(i),
        a = xyz(p, i),
        b = xyz(p, j);
      p.set(a, 3 * j);
      p.set(b, 3 * i);
    }
  r.index = Uint16Array.from({ length: r.index.length }, (_, j) =>
    index(r.index[3 * (f - 1 - Math.floor(j / 3)) + (j % 3)]),
  );
  r.root.center = index(r.root.center);
  for (const l of r.leaves) {
    l.tip = index(l.tip);
    l.root.rim = l.root.rim.map(index);
    for (const s of l.sections) s.ring = s.ring.map(index);
  }
  for (const t of [...r.tepals, ...r.innerTepals]) {
    t.tip = index(t.tip);
    t.rim = t.rim.map(index);
    t.throat = t.throat.map(index);
    t.sections = t.sections.map((s) => s.map(index));
  }
  r.head.shoulder = r.head.shoulder.map(index);
  r.head.ports.reverse();
  for (const p of r.head.ports) p.rim = p.rim.map(index);
  return index;
}
test("preserve the caller's consistent reversed point, face and port order and do not alias input or future output", () => {
  const r = donor(),
    remap = reverse(r),
    m = build(r),
    forbidden = new Set(cuts.map((i) => 24481 - i)),
    retiredIds = new Set(frees.map(remap));
  assert.ok(m.pistil);
  assert.deepEqual(m.pistil.rim, rim.map(remap));
  assert.deepEqual(m.tepals, r.tepals);
  assert.deepEqual(m.innerTepals, r.innerTepals);
  assert.deepEqual(m.leaves, r.leaves);
  const added = m.vertexOwners.flatMap((x, i) =>
    x === own && i < 12243 ? [i] : [],
  );
  assert.deepEqual(new Set(added), new Set(frees.map(remap)));
  for (let i = 0; i < 24482; i++)
    if (!forbidden.has(i)) {
      assert.equal(r.faceIds[i], m.faceIds[i]);
      assert.deepEqual(tri(r.index, i), tri(m.index, i));
    }
  for (let v = 0; v < 12243; v++)
    if (!retiredIds.has(v)) {
      assert.equal(r.vertexIds[v], m.vertexIds[v]);
      assert.deepEqual(xyz(r.position, v), xyz(m.position, v));
      assert.deepEqual(
        xyz(r.referencePosition, v),
        xyz(m.referencePosition, v),
      );
    }
  topology(m, m.position);
  const snap = structuredClone(m);
  r.head.frame.u.fill(0);
  r.head.ports[0].rim.pop();
  r.leaves[0].sections[0].ring.pop();
  r.tepals[1].edges[0].insertedFace = "caller";
  r.innerTepals[2].sections[1].pop();
  r.position.fill(0);
  r.referencePosition.fill(0);
  r.index.fill(0);
  r.vertexIds.fill("bad");
  assert.deepEqual(m, snap);
  const a = build(),
    b = structuredClone(a);
  a.pistil.collar.pop();
  a.head.frame.v.fill(0);
  a.pistil.stigma.capRows[0].pop();
  a.pistil.edges[0].insertedFace = "bad";
  a.position.fill(0);
  assert.deepEqual(build(), b);
});
test("reject invalid old owner, role or mate, altered triples and 1-ULP changes masked by Float32", () => {
  const old = donor(),
    s = old.head.ports.findIndex((p) => p.role === "ovary");
  const v = old.referencePosition.findIndex(
    (x, i) => frees.includes(Math.floor(i / 3)) && x !== 0,
  );
  assert.ok(v >= 0);
  const mutants: Array<(x: R2) => void> = [
    (x) => {
      x.root.origin[0] = -0;
    },
    (x) => {
      x.head.frame.n[0] *= -1;
    },
    (x) => {
      delete x.innerTepals[1];
    },
    (x) => {
      x.innerTepals[1].sections[12][0] = x.tepals[0].sections[1][0];
    },
    (x) => {
      x.tepals[1].edges[0].retainedFace = "bad";
    },
    (x) => {
      delete x.head.ports[s].rim[1];
    },
    (x) => {
      x.head.ports[s].rim.reverse();
    },
    (x) => {
      x.head.ports[s].edges[0].retainedFace =
        x.head.ports[1].edges[0].retainedFace;
    },
    (x) => {
      x.head.ports[s].faces[0] = x.head.ports[1].faces[0];
    },
    (x) => {
      x.head.ports[s].owner = x.head.ports[1].owner;
    },
    (x) => {
      x.faceOwners[5354] = x.head.ports[1].owner;
    },
    (x) => {
      x.index.subarray(5352 * 3, 5352 * 3 + 3).reverse();
    },
    (x) => {
      x.index[5289 * 3 + 2] = frees[0];
    },
    (x) => {
      x.vertexOwners[2724] = own;
    },
    (x) => {
      x.vertexIds[2724] = x.vertexIds[2723];
    },
    (x) => {
      delete x.faceIds[5354];
    },
    (x) => {
      x.position[v] = Math.fround(x.position[v] + 1e-5);
    },
    (x) => {
      new BigUint64Array(x.referencePosition.buffer)[v]++;
      assert.equal(Math.fround(x.referencePosition[v]), x.position[v]);
    },
  ];
  for (const mutate of mutants) {
    const r = structuredClone(old);
    mutate(r);
    assert.throws(() => build(r), /carrier/);
  }
  assert.throws(() => build(null as unknown as R2), /carrier/);
});
function volume(m: Raw, p: P, fs: number[], origin: [number, number, number]) {
  return fs.reduce((v, f) => {
    const [a, b, c] = tri(m.index, f).map((i) => sub(xyz(p, i), origin));
    return v + dot(a, cross(b, c)) / 6;
  }, 0);
}
test("new and old face quality, one closed positive shell and positive pistil increment in both encodings", (t) => {
  const m = build(),
    old = donor();
  assert.ok(m.pistil);
  for (const name of ["referencePosition", "position"] as const) {
    const p = m[name],
      { summary } = topology(m, p);
    const q = quality(m, p),
      inc =
        volume(
          m,
          p,
          m.faceOwners.flatMap((o, f) => (o === own ? [f] : [])),
          m.head.frame.p,
        ) - volume(old, old[name], cuts, m.head.frame.p);
    assert.ok(inc > 0.001);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...summary,
        newQuality: q,
        increment: inc,
      }),
    );
  }
});
test("a stale seal, a disconnected plug, and a near-collapsed real triangle are invalid", () => {
  const m = build();
  assert.ok(m.pistil);
  const old = donor(),
    bug = structuredClone(m),
    p = old.index;
  const mate = cuts[0],
    added = m.faceIds.findIndex((x) => x.startsWith(own + "/f/stigma/cap/"));
  assert.ok(added >= 0);
  bug.index = new Uint16Array([...bug.index, ...tri(p, mate)]);
  bug.faceIds.push(old.faceIds[mate]);
  bug.faceOwners.push(old.faceOwners[mate]);
  const notJoined = structuredClone(m);
  const f = m.faceIds.findIndex((id) => id === m.pistil.edges[0].insertedFace);
  const q = m.pistil.rim[0],
    v = m.vertexIds.length;
  const [a, b, c] = tri(m.index, added);
  for (const enc of [m.referencePosition, m.position]) {
    assert.throws(
      () => topology(bug, enc),
      /same-direction edge|opposite mate/,
    );
    const raw = new (enc instanceof Float64Array ? Float64Array : Float32Array)(
      enc.length + 3,
    );
    raw.set(enc);
    raw.set(xyz(enc, q), enc.length);
    notJoined.vertexIds.push(own + "/wrong-clone");
    notJoined.vertexOwners.push(own);
    notJoined.index[3 * f + tri(m.index, f).indexOf(q)] = v;
    assert.throws(
      () => topology(notJoined, raw),
      /open raw edge|unused|noncyclic/,
    );
    notJoined.vertexIds.pop();
    notJoined.vertexOwners.pop();
    const thin = enc.slice(),
      u = xyz(enc, b),
      w = xyz(enc, c);
    thin.set(
      u.map((x, i) => x + 0.001 * (w[i] - x)),
      3 * a,
    );
    assert.throws(() => quality(m, thin), /pistil quality/);
  }
});
