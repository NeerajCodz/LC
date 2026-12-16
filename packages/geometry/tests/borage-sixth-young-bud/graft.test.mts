import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFifthYoungCalyx } from "../../src/borage/young-fifth-calyx/index.mjs";
import {
  buildBorageSixthYoungBud,
  graftBorageSixthYoungBud,
} from "../../src/borage/sixth-young-bud/index.mjs";

const old = buildBorageFifthYoungCalyx(),
  m = buildBorageSixthYoungBud();
type Input = typeof old;
type Model = typeof m;
const stem = "borage-preview/stalk/6",
  ns = "borage-original/cluster/6/";
const fifthFloor = "borage-original/cluster/5/receptacle/chamber-floor";
const cap = stem + "/f/cap/young/",
  centerTag = stem + "/v/cap/young";
const sixth = m.sixthYoungBud;
const touch = old.ports.sixth,
  edgeRim = touch.rim;
const raw = (x: { index: Uint16Array }, f: number) =>
  Array.from(x.index.subarray(3 * f, 3 * f + 3));
const upper = "borage-preview/stalk/0/f/upper-original/1/0/a";
const label = (k: number) => ns + "receptacle/f/mount/" + k + "/a";
const near = (x: Input, k: number) => x.faceIds.indexOf(cap + k);
function preserve(out: Model, base: Input) {
  const { sixth: consumed, ...ports } = base.ports;
  const i = consumed.center,
    n = base.vertexIds.length;
  assert.equal(out.sixthYoungBud.proofFloor.center, i);
  assert.deepEqual(out.sixthYoungBud.mountRim, consumed.rim);
  assert.deepEqual(out.ports, ports);
  assert.ok(!("sixth" in out.ports));
  assert.equal(out.vertexIds[i], ns + "receptacle/v/chamber-floor/center");
  assert.equal(out.vertexOwners[i], ns + "receptacle");
  assert.ok(!out.vertexIds.includes(centerTag));
  assert.equal(new Set(out.vertexIds).size, out.vertexIds.length);
  assert.equal(new Set(out.faceIds).size, out.faceIds.length);
  assert.equal(out.faceOwners.length, out.faceIds.length);
  assert.equal(out.vertexOwners.length, out.vertexIds.length);
  assert.equal(out.index.length, 3 * out.faceIds.length);
  assert.deepEqual(out.position, new Float32Array(out.referencePosition));
  assert.ok(out.index instanceof Uint16Array && !out.index.includes(65535));
  for (const k of [
    "vertexIds",
    "vertexOwners",
    "referencePosition",
    "position",
  ] as const) {
    const scale = k === "vertexIds" || k === "vertexOwners" ? 1 : 3;
    assert.deepEqual(
      out[k].slice(0, scale * i),
      base[k].slice(0, scale * i),
      k,
    );
    assert.deepEqual(
      out[k].slice(scale * (i + 1), scale * n),
      base[k].slice(scale * (i + 1)),
      k,
    );
  }
  const changed = new Set([
    "vertexIds",
    "vertexOwners",
    "index",
    "faceIds",
    "faceOwners",
    "referencePosition",
    "position",
    "ports",
  ]);
  for (const k of Object.keys(base) as (keyof Input)[])
    if (!changed.has(k)) assert.deepEqual(out[k], base[k], k);
  let retired = 0;
  for (const [f, id] of base.faceIds.entries()) {
    if (id.startsWith(cap)) {
      retired++;
      const k = Number(id.slice(cap.length));
      assert.equal(out.faceIds[f], label(k));
      assert.equal(out.faceOwners[f], ns + "receptacle");
      const [a, b, c] = raw(out, f);
      assert.equal(a, consumed.rim[k]);
      assert.equal(b, consumed.rim[(k + 1) % 24]);
      assert.ok(c >= n);
    } else {
      assert.equal(out.faceIds[f], id);
      assert.equal(out.faceOwners[f], base.faceOwners[f]);
      for (let j = 0; j < 3; j++)
        assert.equal(out.index[3 * f + j], base.index[3 * f + j]);
    }
  }
  assert.equal(retired, 24);
  assert.ok(!out.faceIds.some((id) => id.startsWith(cap)));
}
test("only the sixth cap and its center change; actual fifth tissue, mature geometry and other metadata stay byte-identical", () => {
  const lock = structuredClone(old),
    r = graftBorageSixthYoungBud(old);
  assert.deepEqual(lock, old);
  preserve(r, lock);
  preserve(m, lock);
  assert.deepEqual(m, r);
  assert.equal(sixth.proofFloor.center, 25929);
  assert.ok(!("fifth" in m.ports));
  const floor = old.youngBudFifth.floor;
  assert.deepEqual(m.youngBudFifth, old.youngBudFifth);
  assert.equal(floor.center, 25352);
  assert.equal(m.vertexIds[floor.center], fifthFloor + "/v/center");
  assert.equal(m.vertexOwners[floor.center], fifthFloor);
  assert.deepEqual(
    m.referencePosition.subarray(3 * floor.center, 3 * floor.center + 3),
    old.referencePosition.subarray(3 * floor.center, 3 * floor.center + 3),
  );
  assert.ok(!m.vertexIds.includes("borage-preview/stalk/5/v/cap/young"));
  assert.equal(
    m.faceOwners.filter((i) => i.startsWith("borage-original/cluster/5/"))
      .length,
    3768,
  );
  for (let k = 0; k < 24; k++) {
    assert.equal(near(old, k), 51808 + k);
    const f = old.faceIds.indexOf(fifthFloor + "/f/fan/" + k);
    assert.ok(f >= 0);
    assert.equal(m.faceIds[f], old.faceIds[f]);
    assert.equal(m.faceOwners[f], fifthFloor);
    assert.deepEqual(raw(m, f), [
      floor.center,
      floor.rim[k],
      floor.rim[(k + 1) % 24],
    ]);
  }
  assert.equal(m.upperCyme.firstFace, 47608);
  assert.equal(m.faceIds[47608], upper);
  assert.equal(m.thirdGynoecium.stigma.tip, 19656);
  assert.equal(m.fourthGynoecium.stigma.tip, 21073);
  assert.deepEqual(sixth.frame, {
    clusterId: "borage-preview/cluster/6",
    kind: "young",
    sourceScale: 0.38,
    sourceDelay: 0.14,
    sourceNod: 0.012,
  });
});
function swap(x: Input, i: number, j: number) {
  const a = raw(x, i),
    b = raw(x, j);
  for (const cell of [x.faceIds, x.faceOwners])
    [cell[i], cell[j]] = [cell[j], cell[i]];
  x.index.set(b, 3 * i);
  x.index.set(a, 3 * j);
}
test("a true face relocation with oriented cyclic permutations consumes the same literal mount", () => {
  const x = structuredClone(old),
    f = near(x, 5),
    a = old.upperCyme.firstFace;
  swap(x, f, a);
  x.upperCyme.firstFace = f;
  swap(x, near(x, 10), x.faceIds.length - 1);
  for (let k = 0; k < 24; k++) {
    const c = near(x, k),
      [a, b, d] = raw(x, c);
    x.index.set([b, d, a], 3 * c);
  }
  const y = graftBorageSixthYoungBud(x);
  preserve(y, x);
  assert.deepEqual(y.sixthYoungBud, sixth);
  assert.deepEqual(y.position, m.position);
  assert.equal(y.faceIds[y.upperCyme.firstFace], upper);
  const c = near(x, 11),
    [i, j, k] = raw(x, c);
  x.index.set([i, k, j], 3 * c);
  assert.throws(() => graftBorageSixthYoungBud(x), /sixth.*cap winding/i);
});
test("dishonest owners, stale fan center or cut/collar identity, and altered rounded data fail closed", () => {
  const reject = (f: (x: Input) => void, e: RegExp) => {
    const x = structuredClone(old);
    f(x);
    assert.throws(() => graftBorageSixthYoungBud(x), e);
  };
  const k = 3,
    z = near(old, k),
    i = edgeRim[k],
    mate = old.faceIds.indexOf(stem + "/f/wall/16/2/b");
  reject((x) => {
    x.ports.sixth.center = x.youngBudFifth.floor.center;
  }, /sixth.*center/i);
  reject((x) => {
    x.faceIds[z] += "/moved";
  }, /sixth.*cap winding/i);
  reject((x) => {
    x.faceOwners[z] = "dead";
  }, /sixth.*cap winding/i);
  reject((x) => {
    x.vertexIds[i] += "/other";
  }, /sixth.*rim/i);
  reject((x) => {
    x.vertexOwners[i] = "dead";
  }, /sixth.*rim/i);
  reject((x) => {
    x.faceIds[0] = x.faceIds[z];
  }, /sixth.*identity/i);
  reject((x) => {
    x.vertexIds[0] = x.vertexIds[i];
  }, /sixth.*identity/i);
  reject((x) => {
    x.position[3 * i] += 0.00001;
  }, /sixth.*buffers/i);
  reject((x) => {
    x.referencePosition[3 * i] += 1e-10;
  }, /sixth.*rim/i);
  reject((x) => {
    x.upperCyme.firstFace = z;
  }, /sixth.*upper/i);
  reject((x) => {
    Object.assign(x.ports, { other: { center: 0, rim: [touch.center] } });
  }, /sixth.*center/i);
  reject((x) => {
    x.index[0] = touch.center;
  }, /sixth.*center/i);
  reject((x) => {
    x.faceIds[mate] += "/fake";
  }, /sixth.*mate/i);
  reject((x) => {
    const [a, b, c] = raw(x, mate);
    x.index.set([a, c, b], 3 * mate);
  }, /sixth.*mate/i);
  reject((x) => {
    x.index.set(raw(x, mate), 0);
  }, /sixth.*mate/i);
  reject((x) => {
    x.referencePosition[0] = NaN;
    x.position[0] = NaN;
  }, /sixth.*buffers/i);
  const stale = Object.assign(structuredClone(m), {
    ports: { ...m.ports, sixth: touch },
  });
  assert.throws(() => graftBorageSixthYoungBud(stale), /sixth.*identity/i);
});
test("an obsolete fifth cap receipt, missing real floor, or wrong fifth fan cannot authorize the successor", () => {
  for (const variant of ["cap", "center", "orientation"] as const) {
    const x = structuredClone(old),
      y = x.youngBudFifth;
    if (variant === "cap")
      Object.assign(x.ports, {
        fifth: { center: y.floor.center, rim: y.floor.rim },
      });
    else if (variant === "center") y.floor.center = x.ports.sixth.center;
    else {
      const face = x.faceIds.indexOf(fifthFloor + "/f/fan/1"),
        [a, b, c] = raw(x, face);
      x.index.set([a, c, b], 3 * face);
    }
    assert.throws(() => graftBorageSixthYoungBud(x), /sixth.*fifth/i);
  }
});
test("the new skin cannot overflow the UInt16 primitive-restart ceiling", () => {
  const x = structuredClone(old),
    v = new Float64Array(65535 * 3),
    p = new Float32Array(65535 * 3);
  v.set(x.referencePosition);
  p.set(x.position);
  x.referencePosition = v;
  x.position = p;
  const base = x.vertexIds.length;
  for (let i = base; i < 65535; i++) {
    x.vertexIds.push("surplus/v/" + i);
    x.vertexOwners.push("surplus");
  }
  assert.throws(() => graftBorageSixthYoungBud(x), /Uint16/);
});

type V = [number, number, number];
type P = Float64Array | Float32Array;
const O: V = [0.34, -0.07, 0.04],
  R = 0.0085;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V) => Math.hypot(...a);
const angle = (a: V, b: V) =>
  (Math.atan2(len(cross(a, b)), dot(a, b)) * 180) / Math.PI;
const key = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b);
function audit(x: Model, p: P) {
  const n = x.vertexIds.length,
    links = Array.from({ length: n }, () => new Map<number, number>()),
    normals: V[] = [],
    ids = new Map<number, number>(),
    joined = new Set<number>();
  for (const [j, i] of x.sixthYoungBud.mountRim.entries())
    joined.add(key(i, x.sixthYoungBud.mountRim[(j + 1) % 24]));
  const seenOwners = new Set<string>();
  const point = (i: number): V =>
    sub([p[3 * i], p[3 * i + 1], p[3 * i + 2]], O);
  let min = 180,
    alt = Infinity,
    weld = 0,
    bend = 0,
    volume = 0;
  for (const [f, owner] of x.faceOwners.entries()) {
    const add = owner.startsWith(ns),
      q = raw(x, f);
    assert.ok(new Set(q).size === 3 && q.every((i) => i < n));
    const [a, b, c] = q.map(point),
      v = cross(sub(b, a), sub(c, a)),
      a2 = len(v);
    assert.ok(a2 > 0 && Number.isFinite(a2), "degenerate facet");
    volume += dot(a, cross(b, c)) / 6;
    normals.push(v);
    if (add) {
      seenOwners.add(owner);
      assert.ok(
        x.faceIds[f].startsWith(owner + "/f/"),
        "sixth face owner mismatch",
      );
      assert.ok(
        q.every((i) => x.vertexOwners[i].startsWith(ns) || edgeRim.includes(i)),
      );
    }
    for (let j = 0; j < 3; j++) {
      const i = q[j],
        k = q[(j + 1) % 3],
        l = q[(j + 2) % 3],
        e = key(i, k);
      assert.ok(!links[i].has(k), "repeated directed edge");
      links[i].set(k, l);
      if (add) {
        const a = sub(point(k), point(i));
        min = Math.min(min, angle(a, sub(point(l), point(i))));
        alt = Math.min(alt, a2 / len(a));
      }
      const other = ids.get(e);
      if (other === undefined) {
        ids.set(e, f);
        continue;
      }
      const before = x.faceOwners[other].startsWith(ns);
      if (add !== before) {
        assert.ok(joined.has(e), "alien sixth weld");
        joined.delete(e);
        weld = Math.max(weld, angle(v, normals[other]));
      } else if (add) bend = Math.max(bend, angle(v, normals[other]));
    }
  }
  for (const [i, l] of links.entries()) {
    assert.ok(l.size >= 3, "unlinked vertex");
    const a = l.keys().next().value!;
    let j = a;
    for (let k = 1; k <= l.size; k++) {
      assert.ok(links[j].has(i), "unpaired edge");
      j = l.get(j)!;
      assert.ok(
        j !== undefined && (j !== a || k === l.size),
        "noncyclic vertex link",
      );
    }
    assert.equal(j, a);
  }
  const seen = new Set([0]);
  for (const i of seen) for (const j of links[i].keys()) seen.add(j);
  assert.equal(seen.size, n);
  assert.equal(joined.size, 0);
  assert.equal(n - ids.size + x.faceIds.length, 2);
  assert.ok(volume > 0);
  assert.ok(
    [0, 1, 2, 3, 4].every((k) => seenOwners.has(ns + "calyx/sepal/" + k)),
    "missing authored sepal wall",
  );
  assert.ok(
    min >= 7 && alt > 0.003 * R && weld < 50 && bend < 105,
    "sixth quality loss: " + JSON.stringify({ min, alt, weld, bend }),
  );
  return {
    v: n,
    e: ids.size,
    f: x.faceIds.length,
    volume,
    min,
    alt,
    weld,
    bend,
  };
}
test("both encodings retain one positively oriented shell and only twenty-four literal welds", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...audit(m, p) }));
});
test("reversed collar and forged organ custody fail the actual final topology audit", () => {
  const x = structuredClone(m),
    f = near(old, 1),
    i = 3 * f;
  [x.index[i], x.index[i + 1]] = [x.index[i + 1], x.index[i]];
  assert.throws(
    () => audit(x, x.position),
    /repeated directed edge|unpaired edge/,
  );
  [x.index[i], x.index[i + 1]] = [x.index[i + 1], x.index[i]];
  x.faceOwners[f] = ns + "calyx/sepal/4";
  assert.throws(() => audit(x, x.position), /face owner mismatch/);
});

test("reinstalling the real older cap and its former center cannot close the authored sixth skin", () => {
  const x = structuredClone(m),
    c = touch.center;
  for (let i = 0; i < 24; i++) {
    const f = near(old, i);
    x.index.set(raw(old, f), 3 * f);
    x.faceIds[f] = old.faceIds[f];
    x.faceOwners[f] = old.faceOwners[f];
  }
  x.referencePosition.set(
    old.referencePosition.subarray(3 * c, 3 * c + 3),
    3 * c,
  );
  x.position.set(old.position.subarray(3 * c, 3 * c + 3), 3 * c);
  assert.throws(
    () => audit(x, x.position),
    /unpaired edge|noncyclic vertex link|alien sixth weld/,
  );
});
