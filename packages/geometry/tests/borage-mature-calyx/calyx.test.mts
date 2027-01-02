import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageRootedFork } from "../../src/borage/rooted-fork/index.mjs";
import { buildBorageMatureCalyx } from "../../src/borage/mature-calyx/index.mjs";

type Vec = [number, number, number];
type Mesh = ReturnType<typeof buildBorageMatureCalyx>;
type Positions = Float64Array | Float32Array;
const {
  clusters: [, tip],
  pedicels: [stem],
} = borageFrames();
const source = buildBorageRootedFork();
const center = tip.position;
const R = stem.endRadius;
const calyxId = "borage-original/cluster/1/calyx";
const sepalId = (k: number) => "borage-original/cluster/1/sepal/" + k;
const point = (p: Positions, i: number): Vec => [
  p[i * 3],
  p[i * 3 + 1],
  p[i * 3 + 2],
];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const len = (a: Vec) => Math.hypot(...a);
const unit = (a: Vec) => mul(a, 1 / len(a));
const n = unit(tip.basis[1]);
const h = (v: Vec) => dot(sub(v, center), n) / R;
const radial = (v: Vec) => sub(sub(v, center), mul(n, h(v) * R));
const axisAt = (t: number) => add(center, mul(n, t * R));
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);
const closedEdges = (r: number[]) =>
  r.map((a, i) => edge(a, r[(i + 1) % r.length]));
const mature = source.ports.mature;
const v0 = mature.center;
const f0 = source.index.length / 3 - mature.rim.length;

function verifyPrefix(m: Mesh) {
  assert.equal(m.calyx.clusterId, tip.id);
  assert.equal(tip.kind, "mature");
  assert.equal(m.tipClusterId, tip.id);
  assert.equal(m.coordinateSpace, source.coordinateSpace);
  assert.equal(m.units, source.units);
  assert.deepEqual(m.calyx.rim, mature.rim);
  assert.equal("mature" in m.ports, false);
  assert.deepEqual(m.ports.base, source.ports.base);
  assert.deepEqual(m.ports.continuation, source.ports.continuation);
  assert.equal(v0, source.referencePosition.length / 3 - 1);
  for (const key of ["referencePosition", "position"] as const)
    assert.deepEqual(m[key].slice(0, 3 * v0), source[key].slice(0, 3 * v0));
  assert.deepEqual(m.index.slice(0, 3 * f0), source.index.slice(0, 3 * f0));
  for (const key of ["vertexIds", "vertexOwners"] as const)
    assert.deepEqual(m[key].slice(0, v0), source[key].slice(0, v0));
  for (const key of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(m[key].slice(0, f0), source[key].slice(0, f0));
  assert.equal(
    m.vertexIds.includes(source.vertexIds[v0]),
    false,
    "old mature cap center",
  );
  assert.ok(
    m.faceIds.every((id) => !id.startsWith(stem.id + "/f/cap/mature/")),
    "old mature cap faces",
  );
}

test("replaces only the existing mature proof fan, preserving the actual 24 indices and all retained bytes", () => {
  const m = buildBorageMatureCalyx();
  verifyPrefix(m);
  assert.ok(m.referencePosition instanceof Float64Array);
  assert.ok(m.position instanceof Float32Array);
  assert.ok(m.index instanceof Uint16Array);
  assert.deepEqual(new Float32Array(m.referencePosition), m.position);
  assert.deepEqual(buildBorageMatureCalyx(), m);
});

test("retaining even one old cap face is rejected", () => {
  const m = buildBorageMatureCalyx();
  const cap = source.index.subarray(3 * f0, 3 * f0 + 3);
  const oldPoint = point(source.referencePosition, v0);
  const end = m.referencePosition.length / 3;
  m.referencePosition = new Float64Array([...m.referencePosition, ...oldPoint]);
  m.position = new Float32Array([...m.position, ...oldPoint]);
  m.index = new Uint16Array([...m.index, end, cap[1], cap[2]]);
  m.vertexIds.push(source.vertexIds[v0]);
  m.vertexOwners.push(stem.id);
  m.faceIds.push(source.faceIds[f0]);
  m.faceOwners.push(stem.id);
  assert.throws(() => verifyPrefix(m), /old mature cap center/);
});

function verifyShape(m: Mesh, p: Positions) {
  const { outerRim, innerRim, floorCenter, sepals } = m.calyx;
  // Both decoded points are in the |x| < .5 binade. At its largest
  // spacing, the sum of two round-to-nearest coordinate errors is 2^-25.
  // Project that bound onto the unit arrival axis before comparing heights.
  const pairError =
    p instanceof Float32Array
      ? (2 ** -25 * n.reduce((a, b) => a + Math.abs(b), 0)) / R + 2e-13
      : 2e-13;
  assert.ok(
    p.every((v) => Math.abs(v) < 0.5),
    "height error bound applies to this fixture",
  );
  for (let i = v0; i < p.length / 3; i++)
    assert.ok(h(point(p, i)) > 0.1, "calyx is not wholly distal");
  assert.ok(
    h(point(p, floorCenter)) > 0.1 && h(point(p, floorCenter)) < 0.4,
    "missing inner recess",
  );
  assert.equal(outerRim.length, innerRim.length);
  assert.ok(outerRim.length >= 40);
  const correspond = (a: number[], b: number[]) => {
    assert.equal(a.length, b.length);
    for (let j = 0; j < a.length; j++) {
      const x = point(p, a[j]),
        y = point(p, b[j]);
      assert.ok(len(sub(x, y)) > 0.03 * R, "collapsed matching wall points");
      assert.ok(
        len(radial(x)) > len(radial(y)) + 0.03 * R,
        "wall reversed or pinched",
      );
      assert.ok(Math.abs(h(x) - h(y)) < pairError, "mismatched rim heights");
    }
  };
  correspond(outerRim, innerRim);
  assert.equal(sepals.length, 5);
  const tips: Vec[] = [];
  for (const [k, sepal] of sepals.entries()) {
    const { owner, outer, inner } = sepal;
    assert.equal(owner, sepalId(k));
    assert.ok(outer.length >= 5);
    assert.equal(outer.length, inner.length);
    assert.ok(inner[0].every((j) => innerRim.includes(j)));
    assert.ok(outer[0].every((j) => outerRim.includes(j)));
    assert.ok(
      outer
        .slice(1)
        .flat()
        .every((j) => m.vertexOwners[j] === owner),
      "wrong sepal ownership",
    );
    assert.ok(
      inner
        .slice(1)
        .flat()
        .every((j) => m.vertexOwners[j] === owner),
      "wrong sepal ownership",
    );
    let previous = 0;
    let width = 0;
    for (const [i, row] of outer.entries()) {
      correspond(row, inner[i]);
      const pp = row.map((j) => point(p, j));
      const height = Math.min(...pp.map(h));
      assert.ok(height > previous);
      previous = height;
      width = Math.max(
        width,
        ...pp.flatMap((a) => pp.map((b) => len(sub(a, b)) / R)),
      );
    }
    const valley = h(point(p, outer[0][0]));
    const end = outer[outer.length - 1].map((j) => point(p, j));
    const peak = Math.max(...end.map(h));
    assert.ok(
      valley >= 0.7 && valley <= 1 && valley / (peak - valley) <= 1 / 3,
      "sepal fusion too tall",
    );
    assert.ok(peak >= 3 && peak <= 5, "missing sepal height");
    assert.ok(width / (peak - valley) <= 0.4, "lobe not narrow");
    assert.ok(
      len(sub(end[0], end[end.length - 1])) < 0.2 * R,
      "tip not tapered",
    );
    tips.push(unit(radial(end[Math.floor(end.length / 2)])));
  }
  for (const [i, t] of tips.entries()) {
    const nxt = tips[(i + 1) % tips.length];
    assert.ok(
      dot(n, cross(t, nxt)) > 0.95,
      "five separate, positively ordered tips",
    );
    assert.ok(Math.abs(dot(t, nxt) - Math.cos((2 * Math.PI) / 5)) < 2e-6);
  }
}

test("five original distal sepals, finite wall and deep recessed opening in both buffers", () => {
  const m = buildBorageMatureCalyx();
  for (const p of [m.referencePosition, m.position]) verifyShape(m, p);
});
test("reject an inner wall pinch in emitted data alone and a relabelled fifth sepal", () => {
  const m = buildBorageMatureCalyx();
  const patch = m.calyx.sepals[4];
  const a = patch.outer[1][0],
    b = patch.inner[1][0];
  const p = m.position.slice();
  p.set(point(p, a), 3 * b);
  assert.throws(() => verifyShape(m, p), /collapsed matching wall points/);
  verifyShape(m, m.referencePosition);
  m.vertexOwners[b] = sepalId(0);
  assert.throws(() => verifyShape(m, m.position), /wrong sepal ownership/);
});

test("rotating the fifth lobe onto its neighbor is rejected even with its local wall intact", () => {
  const m = buildBorageMatureCalyx();
  const lobe = m.calyx.sepals[4],
    phi = (-2 * Math.PI) / 5;
  const p = m.referencePosition.slice();
  for (const j of [...lobe.outer.flat(), ...lobe.inner.flat()]) {
    const x = point(p, j),
      a = radial(x);
    p.set(
      add(
        axisAt(h(x)),
        add(mul(a, Math.cos(phi)), mul(cross(n, a), Math.sin(phi))),
      ),
      3 * j,
    );
  }
  assert.throws(() => verifyShape(m, p), /five separate/);
});

function verifyShell(m: Mesh, p: Positions) {
  const nv = p.length / 3,
    nf = m.index.length / 3;
  const vSeen = new Set(m.vertexIds),
    fSeen = new Set(m.faceIds);
  assert.equal(m.vertexIds.length, nv);
  assert.equal(vSeen.size, nv);
  assert.equal(fSeen.size, nf);
  assert.equal(m.faceOwners.length, nf);
  assert.equal(m.vertexOwners.length, nv);
  const links = Array.from({ length: nv }, () => new Map<number, number>());
  const capPort = new Set(closedEdges(mature.rim));
  const joins = new Map<string, string>();
  for (const {
    owner,
    outer: [o],
    inner: [i],
  } of m.calyx.sepals) {
    for (const r of [o, i])
      for (let k = 1; k < r.length; k++) joins.set(edge(r[k - 1], r[k]), owner);
    joins.set(edge(o[0], i[0]), owner);
    joins.set(edge(o[o.length - 1], i[i.length - 1]), owner);
  }
  const incident = new Map<string, string>();
  const seam = new Set(mature.rim);
  const owners = new Set([calyxId, ...m.calyx.sepals.map((s) => s.owner)]);
  let volume6 = 0,
    minAngle = 180;
  const probes = [axisAt(0.14), axisAt(0.62)];
  const angles = [0, 0];
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3));
    const owner = m.faceOwners[f];
    const values = ids.map((i) => point(p, i));
    const [a, b, c] = values.map((v) => sub(v, center));
    assert.ok(len(cross(sub(b, a), sub(c, a))) > 0, "zero-area face");
    volume6 += dot(a, cross(b, c));
    for (const [k, probe] of probes.entries()) {
      const [x, y, z] = values.map((v) => sub(v, probe));
      angles[k] +=
        2 *
        Math.atan2(
          dot(x, cross(y, z)),
          len(x) * len(y) * len(z) +
            dot(x, y) * len(z) +
            dot(x, z) * len(y) +
            dot(y, z) * len(x),
        );
    }
    if (f >= f0) {
      assert.ok(owners.has(owner), "unknown calyx owner");
      for (const [j, x] of values.entries()) {
        const y = unit(sub(values[(j + 1) % 3], x)),
          z = unit(sub(values[(j + 2) % 3], x));
        minAngle = Math.min(minAngle, (Math.acos(dot(y, z)) * 180) / Math.PI);
      }
      assert.ok(
        m.faceIds[f].startsWith(owner + "/f/"),
        "face ID/owner mismatch",
      );
      for (const i of ids) {
        const tag = m.vertexOwners[i];
        assert.ok(
          tag === owner ||
            (owner === calyxId && seam.has(i)) ||
            (owner.startsWith("borage-original/cluster/1/sepal/") &&
              tag === calyxId &&
              i >= v0),
          "wrong new triangle ownership",
        );
      }
    }
    for (let j = 0; j < 3; j++) {
      const i = ids[j],
        l = ids[(j + 1) % 3],
        k = ids[(j + 2) % 3];
      assert.ok(
        i < nv && l < nv && k < nv && i !== l && i !== k && l !== k,
        "invalid indices",
      );
      assert.ok(!links[i].has(l), "repeated directed edge");
      links[i].set(l, k);
      const key = edge(i, l),
        prior = incident.get(key);
      if (
        prior !== undefined &&
        prior !== owner &&
        (owners.has(owner) || owners.has(prior))
      ) {
        if (owner === stem.id || prior === stem.id)
          assert.ok(capPort.delete(key), "unexpected stem seam edge");
        else {
          const s = owner === calyxId ? prior : owner;
          assert.equal(joins.get(key), s, "unexpected sepal seam edge");
          joins.delete(key);
        }
      }
      incident.set(key, owner);
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const start = link.keys().next().value!;
    let k = start;
    for (let a = 1; a <= link.size; a++) {
      assert.ok(links[k].has(i), "missing reverse edge");
      k = link.get(k)!;
      assert.ok(
        k !== undefined && (k !== start || a === link.size),
        "noncyclic vertex link",
      );
    }
    assert.equal(k, start);
  }
  const seen = new Set([0]);
  for (const i of seen) for (const j of links[i].keys()) seen.add(j);
  assert.equal(seen.size, nv, "detached calyx");
  assert.equal(capPort.size, 0, "wrong stem seam");
  assert.equal(joins.size, 0, "missing sepal seams");
  assert.equal(nv - incident.size + nf, 2);
  assert.ok(volume6 > 0);
  assert.ok(
    Math.abs(angles[0] / (4 * Math.PI) - 1) < 1e-10,
    "material below the floor",
  );
  assert.ok(
    Math.abs(angles[1] / (4 * Math.PI)) < 1e-10,
    "bowl cavity is not exterior air",
  );
  assert.ok(minAngle >= 10, "sliver triangle in the new calyx");
  return {
    vertices: nv,
    edges: incident.size,
    faces: nf,
    volume: volume6 / 6,
    minNewAngle: minAngle,
  };
}

function bowlClearance(m: Mesh, p: Positions) {
  const a = axisAt(0.56),
    b = axisAt(5.5);
  let min = Infinity;
  for (let i = 0; i < m.index.length; i += 3) {
    const [x, y, z] = Array.from(m.index.subarray(i, i + 3)).map((j) =>
      point(p, j),
    );
    const v = sub(mul(add(add(x, y), z), 1 / 3), a);
    const rad = sub(v, mul(n, dot(v, n)));
    // Separating projections bound distance from the entire axial probe, not
    // just the two endpoints. All distances stay in authored units.
    const normals = [n, mul(n, -1), ...(len(rad) > 0 ? [unit(rad)] : [])];
    const gap = Math.max(
      ...normals.map(
        (u) =>
          Math.min(dot(x, u), dot(y, u), dot(z, u)) -
          Math.max(dot(a, u), dot(b, u)),
      ),
    );
    min = Math.min(min, gap);
  }
  assert.ok(min > 0.15 * R, "obstructed cup axis: " + min / R);
  return min;
}

test("one outward indexed shell, exact two-sided seams and an open axial air corridor", (t) => {
  const m = buildBorageMatureCalyx();
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: p.constructor.name,
        ...verifyShell(m, p),
        bowlClearance: bowlClearance(m, p),
      }),
    );
});
test("a reversed attachment face and shifted seam do not pass", () => {
  const m = buildBorageMatureCalyx();
  const idx = m.index;
  [idx[3 * f0 + 1], idx[3 * f0 + 2]] = [idx[3 * f0 + 2], idx[3 * f0 + 1]];
  assert.throws(
    () => verifyShell(m, m.position),
    /repeated directed edge|missing reverse edge|noncyclic vertex link/,
  );
  [idx[3 * f0 + 1], idx[3 * f0 + 2]] = [idx[3 * f0 + 2], idx[3 * f0 + 1]];
  const ids = Array.from(mature.rim);
  const j = idx.subarray(3 * f0).findIndex((v) => ids.includes(v)) + 3 * f0;
  idx[j] = ids[(ids.indexOf(idx[j]) + 2) % ids.length];
  assert.throws(
    () => verifyShell(m, m.position),
    /unexpected stem seam edge|repeated directed edge|missing reverse edge|noncyclic vertex link|wrong stem seam/,
  );
});
