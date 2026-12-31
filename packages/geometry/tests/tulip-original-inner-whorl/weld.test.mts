import assert from "node:assert/strict";
import { test } from "node:test";
import {
  custody,
  topology,
  tri,
  xyz,
  dot,
  cross,
  sub,
  type P,
  type Raw,
} from "../tulip-original-rooted/audit.mjs";
import { quality as outerQuality } from "../tulip-original-outer-whorl/fixture.mjs";
import {
  build,
  donor,
  mount,
  inner,
  axes,
  cutOrdinals,
  rimOrdinals,
  roofOrdinals,
  facetQuality,
  type R1,
} from "./fixture.mjs";

test("only the three inner disks become active welded organs", () => {
  const prior = donor(),
    pristine = structuredClone(prior),
    m = build(prior);
  assert.equal(prior.faceOwners.filter((o) => o.startsWith(mount)).length, 18);
  assert.equal(prior.faceOwners.filter((o) => o.startsWith(inner)).length, 0);
  assert.equal(
    m.innerTepals.length,
    3,
    "sealed R1 lacks the three actual inner organs",
  );
  assert.equal(m.stage, "inner-original-R2");
  assert.deepEqual(prior, pristine);
  const oldPorts = prior.head.ports.filter((p) => p.role !== "inner");
  assert.equal(m.head.ports.length, 7);
  assert.deepEqual(m.head.ports, oldPorts);
  assert.equal(
    m.head.ports.reduce((sum, p) => sum + p.faces.length, 0),
    184,
  );
  for (const key of [
    "root",
    "axis",
    "leaves",
    "taxon",
    "units",
    "tepals",
  ] as const)
    assert.deepEqual(m[key], prior[key]);
  assert.deepEqual(m.head.frame, prior.head.frame);
  assert.deepEqual(m.head.shoulder, prior.head.shoulder);
  for (const k of [
    "vertexOwners",
    "vertexIds",
    "referencePosition",
    "position",
  ] as const)
    assert.deepEqual(m[k].slice(0, prior[k].length), prior[k]);
  assert.equal(prior.vertexIds.length, 9028);
  assert.equal(prior.faceIds.length, 18052);
  custody(m);
  const raw = (f: number) => tri(m.index, f),
    present = new Set(m.faceIds),
    uses = new Map<number, string>();
  for (const [f, id] of m.faceIds.entries()) {
    const t = raw(f);
    assert.ok(!m.faceOwners[f].startsWith(mount));
    for (const [k, a] of t.entries()) {
      const key = 65536 * a + t[(k + 1) % 3];
      assert.ok(!uses.has(key));
      uses.set(key, id);
    }
  }
  let kept = 0;
  for (const [f, id] of prior.faceIds.entries()) {
    const s = cutOrdinals.findIndex((x) => x.includes(f));
    if (s === -1) {
      assert.equal(m.faceIds[f], id);
      assert.equal(m.faceOwners[f], prior.faceOwners[f]);
      assert.deepEqual(raw(f), tri(prior.index, f));
      kept++;
    } else {
      assert.equal(prior.faceOwners[f], mount + s);
      assert.equal(m.faceOwners[f], inner + s);
      assert.ok(!present.has(id));
    }
  }
  assert.equal(kept, 18034);
  for (const [s, b] of m.innerTepals.entries()) {
    assert.equal(b.slot, s);
    assert.equal(b.owner, inner + s);
    assert.deepEqual(b.rim, rimOrdinals[s]);
    assert.deepEqual(
      b.retired,
      cutOrdinals[s].map((f) => prior.faceIds[f]),
    );
    assert.deepEqual(
      b.edges.map((x) => x.retainedFace),
      roofOrdinals[s].map((f) => prior.faceIds[f]),
    );
    const belonging = m.faceOwners.flatMap((o, f) =>
      o === b.owner ? [f] : [],
    );
    const indices = new Set(belonging.flatMap(raw)),
      added = [...indices].filter((i) => i >= 9028);
    assert.deepEqual(
      new Set([...indices].filter((i) => i < 9028)),
      new Set(rimOrdinals[s]),
    );
    assert.ok(added.every((i) => m.vertexOwners[i] === b.owner));
    assert.equal(belonging.length, 2 * added.length + 6);
    const nominal = new Set(
      rimOrdinals[s].flatMap((a, i) => [
        a * 65536 + rimOrdinals[s][(i + 1) % 8],
        rimOrdinals[s][(i + 1) % 8] * 65536 + a,
      ]),
    );
    const retiredInternal = new Set<number>();
    for (const f of cutOrdinals[s]) {
      const t = tri(prior.index, f);
      for (const [j, a] of t.entries()) {
        const b = t[(j + 1) % 3],
          k = a * 65536 + b;
        if (nominal.has(k)) continue;
        assert.ok(!uses.has(k), "old cap still in mesh");
        retiredInternal.add(Math.min(a, b) * 65536 + Math.max(a, b));
      }
    }
    assert.equal(retiredInternal.size, 5);
  }
  assert.equal(m.faceIds.length - 18052, 2 * (m.vertexIds.length - 9028));
  const counts = [];
  for (const family of [
    m.innerTepals,
    m.head.ports,
    m.tepals,
    m.leaves.map((l) => l.root),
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
  assert.deepEqual(counts, [24, 68, 24, 62]);
  assert.deepEqual(build(), m);
});

function reverseAll(r: R1) {
  const n = r.vertexIds.length,
    f = r.faceIds.length,
    remap = (i: number) => n - 1 - i;
  for (const k of [
    "vertexIds",
    "vertexOwners",
    "faceIds",
    "faceOwners",
  ] as const)
    r[k].reverse();
  for (const p of [r.referencePosition, r.position]) {
    for (let i = 0; i < Math.floor(n / 2); i++) {
      const j = remap(i),
        a = xyz(p, i),
        b = xyz(p, j);
      p.set(a, 3 * j);
      p.set(b, 3 * i);
    }
  }
  r.index = Uint16Array.from({ length: r.index.length }, (_, j) =>
    remap(r.index[3 * (f - 1 - Math.floor(j / 3)) + (j % 3)]),
  );
  r.root.center = remap(r.root.center);
  for (const leaf of r.leaves) {
    leaf.tip = remap(leaf.tip);
    leaf.root.rim = leaf.root.rim.map(remap);
    for (const x of leaf.sections) x.ring = x.ring.map(remap);
  }
  r.head.shoulder = r.head.shoulder.map(remap);
  r.head.ports.reverse();
  for (const p of r.head.ports) p.rim = p.rim.map(remap);
  for (const t of r.tepals) {
    t.tip = remap(t.tip);
    t.rim = t.rim.map(remap);
    t.sections = t.sections.map((x) => x.map(remap));
    t.throat = t.throat.map(remap);
  }
  return remap;
}
test("accept the fully reversed semantic donor while retaining source ordinals and deep independence", () => {
  const old = donor(),
    remap = reverseAll(old),
    m = build(old),
    f = old.faceIds.length;
  assert.equal(m.innerTepals.length, 3);
  const n = 18052;
  const retired = new Set(cutOrdinals.flat());
  for (let i = 0; i < n; i++)
    if (!retired.has(f - 1 - i)) {
      assert.equal(m.faceIds[i], old.faceIds[i]);
      assert.deepEqual(tri(m.index, i), tri(old.index, i));
    }
  assert.deepEqual(m.tepals, old.tepals);
  assert.deepEqual(m.leaves, old.leaves);
  assert.deepEqual(
    m.head.ports,
    old.head.ports.filter((p) => p.role !== "inner"),
  );
  assert.deepEqual(
    m.innerTepals.map((t) => t.rim),
    rimOrdinals.map((r) => r.map(remap)),
  );
  assert.deepEqual(m.position.subarray(0, old.position.length), old.position);
  assert.deepEqual(
    m.referencePosition.subarray(0, old.referencePosition.length),
    old.referencePosition,
  );
  topology(m, m.position);
  const saved = structuredClone(m);
  old.head.frame.p.fill(0);
  old.root.origin.fill(6);
  old.axis[0].frame.n.fill(0);
  old.tepals[0].sections[0].pop();
  old.tepals[2].edges[0].insertedFace = "mutated";
  old.head.ports[0].rim.pop();
  old.leaves[0].root.retired.pop();
  old.referencePosition.fill(0);
  old.position.fill(0);
  old.vertexIds.fill("mutated");
  assert.deepEqual(m, saved, "output leaked a caller-owned reference");
  const canonical = build(),
    copy = structuredClone(canonical);
  canonical.tepals[1].sections[0].pop();
  canonical.head.frame.p[0] = 9;
  canonical.position.fill(0);
  assert.deepEqual(build(), copy, "mutable state persisted into a fresh call");
});
test("reject wrong phase, duplicate/sparse rows, stale links, old-chip mutation and F32-masked F64 bit flip", () => {
  const coordinate = 3 * rimOrdinals[0][0],
    r = donor();
  const mutations: Array<(x: R1) => void> = [
    (x) => {
      x.root.origin[0] = -0;
    },
    (x) => {
      x.head.frame.p[0] += 0.0001;
    },
    (x) => {
      x.tepals[1].sections[1][0] = x.tepals[1].sections[1][1];
    },
    (x) => {
      x.tepals[0].tip = x.tepals[1].tip;
    },
    (x) => {
      x.tepals[0].edges[0].retainedFace = x.tepals[1].edges[0].retainedFace;
    },
    (x) => {
      x.head.ports[0].rim.reverse();
    },
    (x) => {
      x.head.ports[1].owner = mount + "2";
    },
    (x) => {
      x.head.ports[2].faces[0] = x.head.ports[1].faces[0];
    },
    (x) => {
      x.head.ports[1].edges[1].insertedFace =
        x.head.ports[1].edges[2].insertedFace;
    },
    (x) => {
      x.head.ports[1].edges[0].retainedFace =
        x.head.ports[0].edges[2].retainedFace;
    },
    (x) => {
      x.index
        .subarray(3 * cutOrdinals[1][0], 3 * cutOrdinals[1][0] + 3)
        .reverse();
    },
    (x) => {
      x.index
        .subarray(3 * roofOrdinals[0][4], 3 * roofOrdinals[0][4] + 3)
        .reverse();
    },
    (x) => {
      delete x.vertexIds[77];
    },
    (x) => {
      delete x.head.ports[1].rim[0];
    },
    (x) => {
      x.faceIds[1] = x.faceIds[0];
    },
    (x) => {
      x.vertexIds[1] = x.vertexIds[0];
    },
    (x) => {
      x.faceOwners[cutOrdinals[0][0]] = mount + "1";
    },
    (x) => {
      x.position[coordinate] = Math.fround(x.position[coordinate] + 1e-5);
    },
    (x) => {
      new BigUint64Array(x.referencePosition.buffer)[coordinate]++;
      assert.notEqual(
        x.referencePosition[coordinate],
        r.referencePosition[coordinate],
      );
      assert.equal(
        Math.fround(x.referencePosition[coordinate]),
        r.position[coordinate],
      );
    },
  ];
  for (const mutate of mutations) {
    const bad = structuredClone(r);
    mutate(bad);
    assert.throws(() => build(bad), /carrier/);
  }
  assert.throws(() => build(null as unknown as R1), /carrier/);
});

function contribution(m: Raw, p: P, faces: number[], origin = xyz(p, 0)) {
  return faces.reduce((n, f) => {
    const [a, b, c] = tri(m.index, f).map((i) => sub(xyz(p, i), origin));
    return n + dot(a, cross(b, c)) / 6;
  }, 0);
}
test("quality in both encodings, three positive graft volumes and inherited outer-only checks", (t) => {
  const m = build(),
    old = donor();
  assert.equal(m.innerTepals.length, 3);
  for (const prec of ["referencePosition", "position"] as const) {
    const p = m[prec],
      { summary } = topology(m, p);
    const oldOuter = outerQuality(old, old[prec]),
      currentOuter = outerQuality(m, p);
    assert.deepEqual(currentOuter, oldOuter);
    const quality = facetQuality(m, p);
    const increments = m.innerTepals.map((b, i) => {
      const faces = m.faceOwners.flatMap((s, j) => (s === b.owner ? [j] : []));
      const v =
        contribution(m, p, faces, m.head.frame.p) -
        contribution(old, old[prec], cutOrdinals[i], m.head.frame.p);
      assert.ok(v > 0, "nonpositive graft-volume delta");
      return v;
    });
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...summary,
        newQuality: quality,
        increments,
      }),
    );
  }
});
test("restoring an old cap creates a third use; a collapsed actual blade triangle fails quality", () => {
  const m = build(),
    old = donor(),
    f = cutOrdinals[0][0],
    bug = structuredClone(m);
  assert.equal(m.innerTepals.length, 3);
  bug.faceIds.push(old.faceIds[f]);
  bug.faceOwners.push(old.faceOwners[f]);
  bug.index = Uint16Array.from([...m.index, ...tri(old.index, f)]);
  const j = m.faceIds.findIndex((id) =>
    id.startsWith(inner + "2/f/skin/front/16/"),
  );
  assert.ok(j >= 0);
  const [a, b, c] = tri(m.index, j);
  for (const p of [m.referencePosition, m.position]) {
    assert.throws(
      () => topology(bug, p),
      /same-direction edge|invalid opposite mate/,
    );
    const q = p.slice(),
      u = xyz(p, b),
      v = xyz(p, c);
    q.set(
      u.map((x, i) => x + 0.001 * (v[i] - x)),
      a * 3,
    );
    assert.throws(() => facetQuality(m, q), /inner quality/);
    const testWeld = m.innerTepals[0],
      { local } = axes(m, p, testWeld.rim);
    assert.ok(testWeld.throat.every((i) => local(xyz(p, i))[2] > 0.105));
  }
});
