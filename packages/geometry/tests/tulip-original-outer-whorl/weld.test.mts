import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildActual,
  custody,
  topology,
  tri,
  xyz,
  type Trip,
} from "../tulip-original-rooted/audit.mjs";
import {
  build,
  quality,
  mount,
  tepal,
  cuts,
  rootWalks,
  opposed,
  type R0,
} from "./fixture.mjs";

test("use three actual excisions; preserve all prior vertices, 12,200 raw faces, leaf welds and ten reservations", () => {
  const prior = buildActual(),
    before = structuredClone(prior),
    m = build(prior);
  assert.deepEqual(prior, before);
  assert.equal(m.stage, "outer-original-R1");
  assert.equal(m.tepals.length, 3);
  assert.equal(m.head.ports.length, 10);
  assert.deepEqual(m.head.ports, prior.head.ports.slice(3));
  for (const k of ["axis", "leaves", "root", "units", "taxon"] as const)
    assert.deepEqual(m[k], prior[k]);
  assert.deepEqual(m.head.shoulder, prior.head.shoulder);
  assert.deepEqual(m.head.frame, prior.head.frame);
  for (const k of [
    "vertexIds",
    "vertexOwners",
    "referencePosition",
    "position",
  ] as const)
    assert.deepEqual(m[k].slice(0, prior[k].length), prior[k]);
  custody(m);
  const raw = (f: number) => tri(m.index, f),
    remaining = new Set(m.faceIds);
  const uses = new Map<number, string>();
  for (const [f, id] of m.faceIds.entries()) {
    const v = raw(f);
    for (const [k, a] of v.entries()) {
      const key = 65536 * a + v[(k + 1) % 3];
      assert.ok(!uses.has(key));
      uses.set(key, id);
    }
    assert.ok(!m.faceOwners[f].startsWith(mount));
  }
  let retained = 0;
  for (const [f, id] of prior.faceIds.entries()) {
    const slot = cuts.findIndex((x) => x.includes(f));
    if (slot < 0) {
      assert.equal(m.faceIds[f], id);
      assert.equal(m.faceOwners[f], prior.faceOwners[f]);
      assert.deepEqual(raw(f), tri(prior.index, f));
      retained++;
    } else {
      assert.equal(prior.faceOwners[f], mount + slot);
      assert.equal(m.faceOwners[f], tepal + slot);
      assert.ok(!remaining.has(id));
    }
  }
  assert.equal(retained, 12200);
  for (const [s, t] of m.tepals.entries()) {
    assert.equal(t.slot, s);
    assert.equal(t.owner, tepal + s);
    assert.deepEqual(t.rim, rootWalks[s]);
    assert.deepEqual(
      t.retired,
      cuts[s].map((j) => prior.faceIds[j]),
    );
    assert.deepEqual(
      t.edges.map((x) => x.retainedFace),
      opposed[s].map((j) => prior.faceIds[j]),
    );
    const shared = new Set(
      m.faceOwners.flatMap((o, f) =>
        o === t.owner ? raw(f).filter((i) => i < 6111) : [],
      ),
    );
    assert.deepEqual(shared, new Set(rootWalks[s]));
  }
  const counts: number[] = [];
  for (const batch of [m.tepals, m.head.ports, m.leaves.map((l) => l.root)]) {
    let n = 0;
    for (const { rim, edges } of batch) {
      assert.equal(edges.length, rim.length);
      for (const [k, a] of rim.entries()) {
        const b = rim[(k + 1) % rim.length];
        assert.equal(uses.get(65536 * a + b), edges[k].insertedFace);
        assert.equal(uses.get(65536 * b + a), edges[k].retainedFace);
        n++;
      }
    }
    counts.push(n);
  }
  assert.deepEqual(counts, [24, 92, 62]);
  assert.deepEqual(build(), m);
});
test("validate by semantic key, resolving reordered face, vertex and port ordinals", () => {
  const old = buildActual(),
    n = old.faceIds.length,
    f = cuts[0][0],
    g = n - 1;
  for (const seq of [old.faceIds, old.faceOwners])
    [seq[f], seq[g]] = [seq[g], seq[f]];
  const a = tri(old.index, f),
    b = tri(old.index, g);
  old.index.set(a, 3 * g);
  old.index.set(b, 3 * f);
  const i = rootWalks[1][2],
    j = rootWalks[2][4],
    swap = (k: number) => (k === i ? j : k === j ? i : k);
  for (const z of [old.vertexIds, old.vertexOwners])
    [z[i], z[j]] = [z[j], z[i]];
  for (const p of [old.position, old.referencePosition]) {
    const u = xyz(p, i),
      v = xyz(p, j);
    p.set(u, j * 3);
    p.set(v, i * 3);
  }
  old.index = old.index.map(swap);
  for (const port of old.head.ports) port.rim = port.rim.map(swap);
  old.head.ports.reverse();
  const m = build(old);
  assert.equal(m.faceIds[f], old.faceIds[f]);
  assert.deepEqual(tri(m.index, f), tri(old.index, f));
  assert.equal(m.faceOwners[g], tepal + "0");
  assert.deepEqual(m.tepals[1].rim, rootWalks[1].map(swap));
  assert.deepEqual(m.tepals[2].rim, rootWalks[2].map(swap));
  topology(m, m.position);
});
test("reject a single mutated carrier, phase, mate, cap or paired cast even if F32 hides it", () => {
  const original = buildActual();
  const i = rootWalks[0][0] * 3;
  const attempts: ((r: R0) => void)[] = [
    (r) => {
      r.root.origin[0] = -0;
    },
    (r) => {
      r.head.frame.p[0] += 0.0001;
    },
    (r) => {
      const p = r.head.ports[0];
      p.rim.push(p.rim.shift()!);
    },
    (r) => {
      r.head.ports[1].faces[0] = r.head.ports[0].faces[0];
    },
    (r) => {
      r.head.ports[1].owner = mount + "2";
    },
    (r) => {
      r.head.ports[0].edges[0].retainedFace =
        r.head.ports[1].edges[1].retainedFace;
    },
    (r) => {
      r.head.ports[0].rim.pop();
    },
    (r) => {
      r.faceIds[0] = r.faceIds[1];
    },
    (r) => {
      r.vertexIds[1] = r.vertexIds[0];
    },
    (r) => {
      r.faceOwners[cuts[0][2]] = mount + "1";
    },
    (r) => {
      r.index.subarray(3 * cuts[1][0], 3 * cuts[1][0] + 3).reverse();
    },
    (r) => {
      r.index.subarray(3 * opposed[2][5], 3 * opposed[2][5] + 3).reverse();
    },
    (r) => {
      r.position[i] = Math.fround(r.position[i] + 1e-6);
    },
    (r) => {
      new BigUint64Array(r.referencePosition.buffer)[i]++;
      assert.equal(Math.fround(r.referencePosition[i]), r.position[i]);
    },
  ];
  for (const change of attempts) {
    const r = structuredClone(original);
    change(r);
    assert.throws(() => build(r), /carrier/);
  }
});
test("one oriented outward shell, circular links, established facet bounds and nonzero volumes", (t) => {
  const m = build();
  for (const p of [m.referencePosition, m.position]) {
    const report = quality(m, p);
    const { summary } = topology(m, p);
    assert.ok(summary.volume > 0.399);
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...summary,
        outer: report,
      }),
    );
  }
});
test("retaining a cap makes a third use; pinching a real blade triangle fails the quality floor", () => {
  const m = build(),
    prior = buildActual(),
    f = cuts[0][0],
    over = structuredClone(m);
  over.faceIds.push(prior.faceIds[f]);
  over.faceOwners.push(prior.faceOwners[f]);
  over.index = Uint16Array.from([...m.index, ...tri(prior.index, f)]);
  const k = m.faceOwners.findLastIndex((o) => o === tepal + "1"),
    a = tri(m.index, k) as Trip;
  for (const p of [m.position, m.referencePosition]) {
    assert.throws(() => topology(over, p), /same-direction edge|opposite mate/);
    const q = p.slice(),
      u = xyz(p, a[1]),
      v = xyz(p, a[2]);
    q.set(
      u.map((x, k) => x + 0.001 * (v[k] - x)),
      3 * a[0],
    );
    assert.throws(() => quality(m, q), /outer quality/);
  }
});
test("a malformed non-optional carrier cannot silently request the default geometry", () => {
  assert.throws(() => build(null as unknown as R0), /carrier/);
});
