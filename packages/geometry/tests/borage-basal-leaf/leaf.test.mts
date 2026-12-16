import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageSecondPedicel } from "../../src/borage/second-pedicel/index.mjs";
import { buildBorageBasalLeaf } from "../../src/borage/basal-leaf/index.mjs";
import { openBaseCap } from "../../src/borage/basal-leaf/transplant.mjs";

type M = ReturnType<typeof buildBorageBasalLeaf>;
type P = Float64Array | Float32Array;
type V = [number, number, number];
const prior = buildBorageSecondPedicel();
const R = 0.024,
  oldSlot = 1991,
  first = 3912,
  cut = 24;
const baseV = prior.vertexIds.length,
  baseF = prior.faceIds.length - cut;
const rim = Array.from({ length: 24 }, (_, k) => k);
const axis = "borage-preview/stalk/0";
const shoot = "borage-original/subtending-shoot/stem",
  node = "borage-original/subtending-shoot/leaf-node";
const petiole = "borage-original/lower-leaf/0/petiole",
  blade = "borage-original/lower-leaf/0/blade";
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
const p = (a: P, i: number): V => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
const n = unit(
  rim.reduce<V>(
    (a, i, k) =>
      add(
        a,
        cross(
          p(prior.referencePosition, i),
          p(prior.referencePosition, rim[(k + 1) % rim.length]),
        ),
      ),
    [0, 0, 0],
  ),
);
const u = unit(p(prior.referencePosition, 0)),
  v = cross(n, u);
const y = (v: V) => dot(v, n),
  x = (v: V) => dot(v, u),
  z = (a: V) => dot(a, v);
const rad = (p: V) => sub(p, mul(n, y(p)));
const center = (a: P, ring: number[]) =>
  mul(
    ring.reduce<V>((a0, i) => add(a0, p(a, i)), [0, 0, 0]),
    1 / ring.length,
  );
const edge = (a: number, b: number) => (a < b ? a + ":" + b : b + ":" + a);
const radial = (v: V) => len(rad(v));

function preserve(m: M) {
  assert.equal(m.vertexIds[oldSlot], shoot + "/v/cap/proximal");
  assert.equal(m.vertexOwners[oldSlot], shoot);
  assert.equal(m.ports.base.center, oldSlot);
  assert.deepEqual(m.basalLeaf.cymeRim, rim);
  assert.deepEqual(m.ports.continuation, prior.ports.continuation);
  assert.deepEqual(m.ports.second, prior.ports.second);
  for (const k of ["position", "referencePosition"] as const) {
    assert.deepEqual(
      m[k].subarray(0, 3 * oldSlot),
      prior[k].subarray(0, 3 * oldSlot),
    );
    assert.deepEqual(
      m[k].subarray(3 * (oldSlot + 1), 3 * baseV),
      prior[k].subarray(3 * (oldSlot + 1)),
    );
  }
  for (const k of ["vertexIds", "vertexOwners"] as const) {
    assert.deepEqual(m[k].slice(0, oldSlot), prior[k].slice(0, oldSlot));
    assert.deepEqual(
      m[k].slice(oldSlot + 1, baseV),
      prior[k].slice(oldSlot + 1),
    );
  }
  assert.deepEqual(
    m.index.subarray(0, 3 * baseF),
    new Uint16Array([
      ...prior.index.subarray(0, 3 * first),
      ...prior.index.subarray(3 * (first + cut)),
    ]),
  );
  for (const k of ["faceIds", "faceOwners"] as const)
    assert.deepEqual(m[k].slice(0, baseF), [
      ...prior[k].slice(0, first),
      ...prior[k].slice(first + cut),
    ]);
  assert.ok(!m.vertexIds.includes(axis + "/v/cap/base"));
  assert.ok(
    m.faceIds.every((f) => !f.startsWith(axis + "/f/cap/base/")),
    "obsolete basal fan retained",
  );
  for (const k of [
    "secondFork",
    "calyx",
    "gynoecium",
    "corolla",
    "androecium",
    "faucalScales",
    "mouth",
    "throat",
    "axisSample",
    "landmarks",
    "tipClusterId",
  ] as const)
    assert.deepEqual(m[k], prior[k]);
}
test("retire only the old base fan, preserve every other byte and first/second anatomy reference", () => {
  const m = buildBorageBasalLeaf();
  preserve(m);
  assert.ok(
    m.position instanceof Float32Array &&
      m.referencePosition instanceof Float64Array &&
      m.index instanceof Uint16Array,
  );
  assert.deepEqual(m.position, new Float32Array(m.referencePosition));
  assert.deepEqual(buildBorageBasalLeaf(), m);
});
test("base input guard rejects a snapped rim and changed proof fan", () => {
  const m = buildBorageSecondPedicel();
  m.position[1] += 0.0001;
  assert.throws(() => openBaseCap(m), /base rim/);
  const a = buildBorageSecondPedicel();
  [a.index[3 * first + 1], a.index[3 * first + 2]] = [
    a.index[3 * first + 2],
    a.index[3 * first + 1],
  ];
  assert.throws(() => openBaseCap(a), /base cap/);
  const o = buildBorageBasalLeaf();
  o.faceIds.push(prior.faceIds[first]);
  o.faceOwners.push(prior.faceOwners[first]);
  assert.throws(() => preserve(o), /obsolete basal fan retained/);
});

function shape(m: M, a: P) {
  const q = m.basalLeaf,
    pts = (r: number[]) => r.map((i) => p(a, i));
  assert.ok(dot(unit(center(a, q.firstShootRing)), mul(n, -1)) > 0.999);
  assert.ok(Math.abs(y(p(a, oldSlot)) / R + 9) < 2e-6);
  assert.ok(q.nodeRim.length === 24 && q.throat.length === 24);
  const throat = center(a, q.throat),
    neck = center(a, q.bladeRings[0]);
  assert.ok(y(throat) / R < -5.8 && y(throat) / R > -6.5, "unrooted leaf");
  const petioleLength = (x(neck) - x(throat)) / R;
  assert.ok(
    petioleLength >= 1.4 && petioleLength <= 2.2,
    "disproportionate petiole",
  );
  assert.ok(q.petioleRings.flat().every((i) => m.vertexOwners[i] === petiole));
  assert.ok(
    q.bladeRings
      .slice(1)
      .flat()
      .every((i) => m.vertexOwners[i] === blade),
  );
  const bladeLength = (x(p(a, q.bladeTip)) - x(neck)) / R;
  assert.ok(bladeLength >= 8 && bladeLength <= 10);
  const widths = q.bladeRings.map((r) => {
    const lateral = pts(r).map(z);
    return (Math.max(...lateral) - Math.min(...lateral)) / R;
  });
  const maxWidth = Math.max(...widths),
    peak = widths.indexOf(maxWidth);
  const peakT =
    (x(center(a, q.bladeRings[peak])) - x(neck)) / (bladeLength * R);
  assert.ok(
    maxWidth >= 4 && maxWidth <= 5 && peakT > 0.3 && peakT < 0.65,
    "not a tapered ovate blade",
  );
  assert.ok(
    widths[0] < 1 && widths[widths.length - 1] < 0.2,
    "blade neck or apex not tapered",
  );
  let minThickness = Infinity,
    minRib = Infinity;
  for (const [i, ring] of q.bladeRings.entries()) {
    const zz = pts(ring);
    if (i === 0 || widths[i] < 0.25) continue;
    const half = ring.length / 2;
    for (let j = 1; j < half; j++) {
      // In the shared lenticular ring the two sides meet only at the
      // margins; every corresponding interior point has real thickness.
      const thickness = (y(zz[ring.length - j]) - y(zz[j])) / R;
      minThickness = Math.min(minThickness, thickness);
    }
    if (widths[i] > 3.6) {
      const j = (3 * ring.length) / 4;
      minRib = Math.min(
        minRib,
        (y(zz[j]) - 0.5 * (y(zz[j - 1]) + y(zz[j + 1]))) / R,
      );
    }
  }
  assert.ok(minThickness > 0.025, "flat/pinched lamina");
  assert.ok(minRib > 0.035, "not an integrated raised midrib");
  return { petioleLength, bladeLength, maxWidth, peakT, minThickness, minRib };
}

function tissueCorridor(m: M, a: P) {
  const root = m.basalLeaf.nodeCenter,
    target = center(a, m.basalLeaf.throat);
  assert.ok(Math.abs(y(root) / R + 6.25) < 2e-6);
  const middle = mul(add(root, target), 0.5),
    d = unit(sub(target, root));
  let minimum = Infinity,
    winding = 0;
  for (let i = 0; i < m.index.length; i += 3) {
    const ids = Array.from(m.index.subarray(i, i + 3)),
      points = ids.map((j) => p(a, j));
    const [x, y, z] = points.map((q) => sub(q, middle));
    winding +=
      2 *
      Math.atan2(
        dot(x, cross(y, z)),
        len(x) * len(y) * len(z) +
          dot(x, y) * len(z) +
          dot(x, z) * len(y) +
          dot(y, z) * len(x),
      );
    const t = sub(center(a, ids), root),
      c = sub(t, mul(d, dot(t, d)));
    const vectors = [t, c, sub(t, sub(target, root)), d, mul(d, -1)];
    const gaps = vectors
      .filter((v) => len(v) > 0)
      .map(unit)
      .map(
        (q) =>
          Math.min(...points.map((p) => dot(p, q))) -
          Math.max(dot(root, q), dot(target, q)),
      );
    minimum = Math.min(minimum, Math.max(...gaps));
  }
  assert.ok(
    Math.abs(winding / (4 * Math.PI) - 1) < 1e-9,
    "petiole corridor is not connected tissue",
  );
  assert.ok(minimum > 0.14 * R, "pinched leaf-node throat: " + minimum / R);
  return minimum / R;
}

function envelope(m: M, a: P) {
  let maxShoot = 0,
    maxFoliage = -Infinity,
    minOld = Infinity;
  for (let i = 0; i < baseV; i++)
    if (i !== oldSlot) minOld = Math.min(minOld, y(p(a, i)));
  assert.ok(minOld > -0.099);
  for (let i = 0; i < a.length / 3; i++) {
    if (i < baseV && i !== oldSlot) continue;
    const v = p(a, i);
    if (m.vertexOwners[i] === shoot) {
      assert.ok(y(v) < 0, "upward intrusion from new basal shaft");
      maxShoot = Math.max(maxShoot, radial(v));
    } else maxFoliage = Math.max(maxFoliage, y(v));
  }
  assert.ok(
    maxShoot < 0.04 && maxFoliage < -0.125,
    "new foliage safety envelope violated",
  );
  // Retained triangles with negative axial reach remain radially remote.
  // Check the clipped triangle itself, not only its vertices.
  let closest = Infinity;
  for (let f = 0; f < baseF; f++) {
    const verts = Array.from(m.index.subarray(3 * f, 3 * f + 3)).map((i) =>
        p(a, i),
      ),
      h = verts.map(y);
    const inside = verts.filter((_, i) => h[i] <= -1e-6);
    if (!inside.length) continue;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (h[i] <= -1e-6 !== h[j] <= -1e-6)
        inside.push(
          add(
            verts[i],
            mul(sub(verts[j], verts[i]), (-1e-6 - h[i]) / (h[j] - h[i])),
          ),
        );
    }
    const bearing = unit(inside.reduce<V>((s, x) => add(s, rad(x)), [0, 0, 0]));
    closest = Math.min(closest, ...inside.map((p) => dot(rad(p), bearing)));
  }
  assert.ok(closest > 0.28, "retained anatomy enters the basal shaft envelope");
  return { maxShoot, maxFoliage, minOld, oldLowerRadialBound: closest };
}

function topology(m: M, a: P) {
  const nv = a.length / 3,
    nf = m.index.length / 3;
  assert.equal(m.vertexIds.length, nv);
  assert.equal(m.vertexOwners.length, nv);
  assert.equal(m.faceIds.length, nf);
  assert.equal(m.faceOwners.length, nf);
  assert.equal(new Set(m.vertexIds).size, nv);
  assert.equal(new Set(m.faceIds).size, nf);
  const edges = (r: number[]) =>
    new Set(r.map((x, i) => edge(x, r[(i + 1) % r.length])));
  const basal = m.basalLeaf,
    junction = edges(rim),
    allowed = new Map([
      [shoot + " " + node, edges(basal.nodeRim)],
      [node + " " + petiole, edges(basal.throat)],
      [petiole + " " + blade, edges(basal.bladeRings[0])],
    ]);
  const inc = new Map<string, number>(),
    links = Array.from({ length: nv }, () => new Map<number, number>());
  let vol = 0,
    minAngle = 180,
    minAltitude = Infinity;
  for (let f = 0; f < nf; f++) {
    const ids = Array.from(m.index.subarray(3 * f, 3 * f + 3)),
      owner = m.faceOwners[f];
    assert.ok(ids.every((i) => i < nv) && new Set(ids).size === 3, "bad index");
    const [x, y, z] = ids.map((i) => p(a, i));
    const area2 = len(cross(sub(y, x), sub(z, x)));
    assert.ok(area2 > 0);
    vol += dot(x, cross(y, z));
    if (f >= baseF) {
      assert.ok(
        [shoot, node, petiole, blade].includes(owner) &&
          m.faceIds[f].startsWith(owner + "/f/"),
        "wrong patch owner",
      );
      for (const i of ids)
        assert.ok(
          i >= baseV || rim.includes(i) || i === oldSlot,
          "borrowed nonroot prior vertex",
        );
    }
    for (let k = 0; k < 3; k++) {
      const i = ids[k],
        j = ids[(k + 1) % 3],
        l = ids[(k + 2) % 3],
        key = edge(i, j),
        prev = inc.get(key);
      if (f >= baseF && prev !== undefined) {
        const before = m.faceOwners[prev];
        if (prev < baseF)
          assert.ok(
            owner === shoot && junction.delete(key),
            "wrong original rim seam",
          );
        else if (before !== owner)
          assert.ok(
            allowed.get(before + " " + owner)?.delete(key) ||
              allowed.get(owner + " " + before)?.delete(key),
            "wrong new tissue seam",
          );
      }
      inc.set(key, f);
      assert.ok(!links[i].has(j), "repeated directed edge");
      links[i].set(j, l);
      if (f < baseF) continue;
      const v = sub(p(a, j), p(a, i)),
        w = sub(p(a, l), p(a, i));
      minAngle = Math.min(
        minAngle,
        (Math.atan2(len(cross(v, w)), dot(v, w)) * 180) / Math.PI,
      );
      minAltitude = Math.min(minAltitude, area2 / len(v));
    }
  }
  for (const [i, link] of links.entries()) {
    assert.ok(link.size >= 3);
    const found = link.keys().next().value!;
    let j = found;
    for (let k = 1; k <= link.size; k++) {
      assert.ok(links[j].has(i), "unpaired halfedge");
      j = link.get(j)!;
      assert.ok(
        j !== undefined && (j !== found || k === link.size),
        "split link",
      );
    }
    assert.equal(j, found);
  }
  const visited = new Set([0]);
  for (const i of visited) for (const j of links[i].keys()) visited.add(j);
  assert.equal(visited.size, nv);
  assert.equal(nv - inc.size + nf, 2);
  assert.equal(junction.size, 0);
  for (const side of allowed.values()) assert.equal(side.size, 0);
  for (const port of [m.ports.base, m.ports.continuation, m.ports.second])
    assert.deepEqual(new Set(links[port.center].keys()), new Set(port.rim));
  assert.ok(vol > 0);
  assert.ok(minAngle >= 10, "new sliver: " + minAngle);
  assert.ok(minAltitude > 0.003 * R);
  return { v: nv, e: inc.size, f: nf, volume: vol / 6, minAngle, minAltitude };
}

test("one outward sheet with real rooted lower foliage, thick cambered blade and safe contact envelope", (t) => {
  const m = buildBorageBasalLeaf();
  for (const a of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({
        precision: a.constructor.name,
        ...topology(m, a),
        ...shape(m, a),
        ...envelope(m, a),
        nodeThroat: tissueCorridor(m, a),
      }),
    );
});
test("flattened lamina, lost root, wrong owner and raised leaf are all rejected", () => {
  const m = buildBorageBasalLeaf(),
    a = m.position;
  const flat = a.slice();
  for (const i of m.basalLeaf.bladeRings.flat())
    flat.set(sub(p(a, i), mul(n, y(p(a, i)) + 0.14)), 3 * i);
  assert.throws(
    () => shape(m, flat),
    /flat\/pinched lamina|integrated raised midrib/,
  );
  const own = m.faceOwners[baseF];
  m.faceOwners[baseF] = blade;
  assert.throws(() => topology(m, a), /wrong patch owner/);
  m.faceOwners[baseF] = own;
  m.index[3 * baseF] = rim[5];
  assert.throws(
    () => topology(m, a),
    /wrong original rim seam|repeated directed edge|unpaired halfedge|split link/,
  );
  const raised = a.slice(),
    i = m.basalLeaf.bladeTip;
  raised.set(add(p(a, i), mul(n, 0.08)), 3 * i);
  assert.throws(() => envelope(m, raised), /foliage safety envelope/);
});
