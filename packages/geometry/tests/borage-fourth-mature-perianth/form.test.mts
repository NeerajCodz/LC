import assert from "node:assert/strict";
import { test } from "node:test";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { buildBorageFourthMaturePerianth } from "../../src/borage/fourth-mature-perianth/index.mjs";

const m = buildBorageFourthMaturePerianth(),
  part = m.fourthPerianth;
const ns = "borage-original/cluster/4/";
type V = [number, number, number];
type P = Float32Array | Float64Array;
const radius = 0.0085,
  origin: V = [0.64, 0.09, -0.18],
  axis: V = [0.64, -0.48, -0.6],
  u: V = [0.7593189305143975, 0.5146265818067299, 0.39823892710330705];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (x: V) => Math.hypot(...x);
const angle = (a: V, b: V) =>
  (Math.atan2(len(cross(a, b)), dot(a, b)) * 180) / Math.PI;
const read = (p: P, i: number): V => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const loc = (p: P, i: number) => mul(sub(read(p, i), origin), 1 / radius);
const h = (v: V) => dot(v, axis),
  radial = (v: V) => sub(v, mul(axis, h(v))),
  r = (v: V) => len(radial(v));
const ring = new Set(part.mountRim);
const old = (i: number) => !m.vertexOwners[i].startsWith(ns);
const owners = new Set([
  ns + "calyx",
  ns + "receptacle",
  ns + "corolla/tube",
  ...part.calyx.sepals.map((x) => x.owner),
  ...part.corolla.petals.map((x) => x.owner),
]);
const span = (x: number[]) => Math.max(...x) - Math.min(...x);

function shell(p: P, ids = m.index, labels = m.faceOwners) {
  const nv = m.vertexIds.length,
    nf = m.faceIds.length;
  assert.equal(p.length, 3 * nv);
  assert.equal(m.vertexOwners.length, nv);
  assert.equal(ids.length, 3 * nf);
  assert.equal(labels.length, nf);
  assert.ok(nv <= 65535);
  assert.equal(new Set(m.vertexIds).size, nv);
  assert.equal(new Set(m.faceIds).size, nf);
  const links = Array.from({ length: nv }, () => new Map<number, number>());
  const incidence = new Map<number, number>(),
    normals: V[] = [];
  const observed = new Set<string>();
  const key = (a: number, b: number) => Math.min(a, b) * nv + Math.max(a, b);
  const boundary = new Set(
    part.mountRim.map((i, k) => key(i, part.mountRim[(k + 1) % 24])),
  );
  let volume = 0,
    minAngle = 180,
    minAltitude = Infinity,
    maxBend = 0,
    seamBend = 0,
    oriented = 0;
  for (let f = 0; f < nf; f++) {
    const owner = labels[f],
      id = m.faceIds[f],
      fresh = id.startsWith(ns);
    const corners = Array.from(ids.subarray(3 * f, 3 * f + 3)),
      pts = corners.map((i) => sub(read(p, i), origin));
    const [a, b, c] = pts,
      normal = cross(sub(b, a), sub(c, a)),
      doubleArea = len(normal);
    assert.ok(doubleArea > 0 && Number.isFinite(doubleArea), "invalid facet");
    normals.push(normal);
    volume += dot(a, cross(b, c)) / 6;
    if (fresh) {
      assert.ok(
        owners.has(owner) && id.startsWith(owner + "/f/"),
        "unowned facet",
      );
      observed.add(owner);
      assert.ok(
        corners.every((i) => ring.has(i) || !old(i)),
        "unrelated survivor in graft",
      );
      const centroid = add(add(a, b), c),
        dir = radial(centroid);
      if (id.includes("/f/top/") || id.includes("/f/back/")) {
        assert.ok(
          dot(normal, axis) * (id.includes("/f/top/") ? 1 : -1) > 0,
          "reversed petal skin",
        );
        oriented++;
      } else if (id.includes("/f/inner/") || id.includes("/f/outer/")) {
        assert.ok(
          dot(normal, dir) * (id.includes("/f/inner/") ? -1 : 1) > 0,
          "reversed wall",
        );
        oriented++;
      }
    }
    for (const [j, i] of corners.entries()) {
      const x = corners[(j + 1) % 3],
        y = corners[(j + 2) % 3];
      assert.ok(!links[i].has(x), "duplicate half-edge");
      links[i].set(x, y);
      const edge = key(i, x),
        other = incidence.get(edge);
      if (other !== undefined) {
        const oldFace = !m.faceIds[other].startsWith(ns);
        if (fresh === oldFace) {
          assert.ok(boundary.delete(edge), "wrong seam");
          seamBend = Math.max(seamBend, angle(normal, normals[other]));
        } else if (fresh)
          maxBend = Math.max(maxBend, angle(normal, normals[other]));
      } else incidence.set(edge, f);
      if (fresh) {
        const q = sub(pts[(j + 1) % 3], pts[j]),
          s = sub(pts[(j + 2) % 3], pts[j]);
        minAngle = Math.min(minAngle, angle(q, s));
        minAltitude = Math.min(minAltitude, doubleArea / len(q));
      }
    }
  }
  for (const [i, link] of links.entries()) {
    if (!old(i))
      assert.ok(
        owners.has(m.vertexOwners[i]) &&
          m.vertexIds[i].startsWith(m.vertexOwners[i] + "/v/"),
      );
    const first = link.keys().next().value!;
    assert.ok(link.size >= 3, "orphan or invalid link");
    let j = first;
    for (let k = 0; k < link.size; k++) {
      assert.ok(links[j].has(i), "unpaired half-edge");
      j = link.get(j)!;
      assert.ok(
        j !== undefined && (j !== first || k + 1 === link.size),
        "split vertex link",
      );
    }
    assert.equal(j, first);
  }
  const seen = new Set([0]);
  for (const i of seen) for (const j of links[i].keys()) seen.add(j);
  assert.equal(seen.size, nv);
  assert.equal(nv - incidence.size + nf, 2);
  assert.equal(boundary.size, 0);
  assert.equal(observed.size, 13);
  assert.ok(oriented > 5000 && volume > 0);
  assert.deepEqual(
    new Set(links[part.proofFloor.center].keys()),
    new Set(part.proofFloor.rim),
  );
  assert.ok(
    minAngle > 10 && minAltitude > 0.004 * radius,
    "sliver triangle " + minAngle,
  );
  assert.ok(
    seamBend < 8 && maxBend < 110,
    "mount/skin crease " + seamBend + " " + maxBend,
  );
  return {
    v: nv,
    e: incidence.size,
    f: nf,
    volume,
    minAngle,
    minAltitude,
    seamBend,
    maxBend,
    oriented,
  };
}

function form(p: P) {
  const q = (i: number) => loc(p, i);
  let oldH = -Infinity,
    newH = Infinity,
    thickness = Infinity,
    support = Infinity;
  for (let i = 0; i < m.vertexIds.length; i++) {
    const height = h(q(i));
    if (ring.has(i)) assert.ok(Math.abs(height * radius) < 3e-8);
    else if (old(i)) oldH = Math.max(oldH, height * radius);
    else newH = Math.min(newH, height);
  }
  assert.ok(oldH < -0.00594 && newH > 0.12, "backward graft");
  const angleFrom = (i: number, degrees: number) => {
    const a = (degrees * Math.PI) / 180,
      dir = add(mul(u, Math.cos(a)), mul(cross(axis, u), Math.sin(a))),
      point = q(i);
    support = Math.min(support, dot(point, dir));
    return angle(radial(point), dir);
  };
  const sepalH: number[] = [],
    petalR: number[] = [],
    camber: number[] = [],
    roll: number[] = [];
  let sepAngle = 0,
    petAngle = 0;
  assert.equal(part.calyx.sepals.length, 5);
  assert.equal(part.corolla.petals.length, 5);
  for (const [k, s] of part.calyx.sepals.entries()) {
    assert.equal(s.owner, ns + "sepal/" + k);
    const tip = s.outer.at(-1)![3];
    sepalH.push(h(q(tip)));
    assert.ok(
      h(q(tip)) > 2.54 &&
        h(q(tip)) < 3.2 &&
        r(q(tip)) - r(q(s.outer[0][3])) > 0.5,
    );
    for (const i of s.outer.flat().concat(s.inner.flat(), s.margin))
      sepAngle = Math.max(sepAngle, angleFrom(i, 72 * k));
    for (const [j, row] of s.outer.entries())
      for (const [c, i] of row.entries()) {
        const skin = r(q(i)) - r(q(s.inner[j][c]));
        assert.ok(skin > 0.08, "sepal thickness");
        thickness = Math.min(thickness, skin);
      }
  }
  for (const [k, b] of part.corolla.petals.entries()) {
    assert.equal(b.owner, ns + "corolla/petal/" + k);
    for (const i of b.top.flat().concat(b.back.flat(), b.margin)) {
      petAngle = Math.max(petAngle, angleFrom(i, 36 + 72 * k));
      assert.ok(h(q(i)) > 1 && h(q(i)) < 1.64, "non-rotate blade");
    }
    for (const [j, row] of b.top.entries())
      for (const [c, i] of row.entries()) {
        const skin = h(q(i)) - h(q(b.back[j][c]));
        assert.ok(skin > 0.08, "petal thickness");
        thickness = Math.min(thickness, skin);
      }
    const reach = Math.max(
      ...b.top
        .flat()
        .concat(b.margin)
        .map((i) => r(q(i))),
    );
    petalR.push(reach);
    assert.ok(reach > 3.3 && reach < 3.9);
    const spanAt = (row: number[]) =>
      len(radial(sub(q(row[0]), q(row.at(-1)!))));
    const mid = b.top[Math.floor(b.top.length / 2)],
      edge = spanAt(mid);
    assert.ok(
      edge > 2.5 * spanAt(b.top[0]) && edge > 2 * spanAt(b.top.at(-1)!),
      "not an ovate shoulder",
    );
    const left = h(q(mid[0])),
      right = h(q(mid.at(-1)!));
    camber.push(h(q(mid[3])) - (left + right) / 2);
    roll.push(right - left);
  }
  assert.ok(
    span(sepalH) > 0.4 &&
      span(petalR) > 0.43 &&
      span(camber) > 0.075 &&
      span(roll) > 0.14,
    "repeated profile",
  );
  const angGap = 36 - sepAngle - petAngle;
  // Convex angular sectors and linear radial supports bound the entire
  // two whorls (including the rolled rims), not just their center lines.
  const gap = 2 * support * Math.sin((angGap * Math.PI) / 360);
  assert.ok(
    sepAngle < 16 && petAngle < 16 && angGap > 4 && gap > 0.07,
    "whorl overlap",
  );
  const normalized = (a: number[]) =>
    a.map((x) => (5 * x) / a.reduce((s, v) => s + v, 0));
  const pattern = normalized(petalR);
  const { clusters } = borageFrames();
  const differences = [
    m.corolla,
    m.secondPerianth.corolla,
    m.thirdPerianth.corolla,
  ].map(({ petals }, i) => {
    const b = clusters[i + 1],
      localAxis = mul(b.basis[1], 1 / b.scale);
    const earlier = normalized(
      petals.map((a) =>
        Math.max(
          ...a.top
            .flat()
            .map((j) => len(cross(localAxis, sub(read(p, j), b.position)))),
        ),
      ),
    );
    return Math.min(
      ...[1, -1].flatMap((s) =>
        pattern.map(
          (_, j) =>
            Math.hypot(
              ...pattern.map((x, k) => x - earlier[(j + s * k + 5) % 5]),
            ) / Math.sqrt(5),
        ),
      ),
    );
  });
  assert.ok(
    Math.min(...differences) > 0.026,
    "restaged earlier blade proportions",
  );
  assert.ok(
    part.corolla.innerRim.every(
      (i) =>
        r(q(i)) > 0.74 && r(q(i)) < 0.76 && h(q(i)) > 1.19 && h(q(i)) < 1.25,
    ),
  );
  assert.ok(
    part.proofFloor.rim.every(
      (i) =>
        r(q(i)) > 0.31 && r(q(i)) < 0.33 && h(q(i)) > 0.26 && h(q(i)) < 0.27,
    ),
  );
  return {
    oldH,
    newH,
    thickness,
    sepAngle,
    petAngle,
    gap,
    differences,
    sepalH,
    petalR,
    camber,
    roll,
  };
}

// Separating planes bound the distance to the whole bore segment. Use
// signed solid angle to distinguish actual air from a sealed inner pocket.
function throat(p: P) {
  let clearance = Infinity,
    air = 0,
    base = 0;
  const angleAt = (v: V[], at: number) => {
    const [a, b, c] = v.map((x) => sub(x, mul(axis, at)));
    return (
      2 *
      Math.atan2(
        dot(a, cross(b, c)),
        len(a) * len(b) * len(c) +
          dot(a, b) * len(c) +
          dot(b, c) * len(a) +
          dot(c, a) * len(b),
      )
    );
  };
  for (let j = 0; j < m.index.length; j += 3) {
    const v = Array.from(m.index.subarray(j, j + 3)).map((i) => loc(p, i));
    const radialAxis = radial(add(add(v[0], v[1]), v[2]));
    const lateral =
      len(radialAxis) > 0
        ? Math.min(...v.map((x) => dot(x, radialAxis) / len(radialAxis)))
        : 0;
    clearance = Math.min(
      clearance,
      Math.max(
        lateral,
        0.57 - Math.max(...v.map(h)),
        Math.min(...v.map(h)) - 4,
      ),
    );
    air += angleAt(v, 0.57);
    base += angleAt(v, 0.15);
  }
  assert.ok(clearance > 0.29, "plugged throat");
  assert.ok(
    Math.abs(air) < 1e-7 && Math.abs(base - 4 * Math.PI) < 1e-7,
    "wrong throat winding",
  );
  return clearance;
}

const third = borageFrames().clusters[3],
  thirdR = borageFrames().pedicels[2].endRadius,
  unit = (v: V) => mul(v, 1 / len(v)),
  thirdAxis = unit(third.basis[1]),
  thirdRim = sub(
    read(m.referencePosition, m.thirdPerianth.mountRim[0]),
    third.position,
  ),
  thirdU = unit(sub(thirdRim, mul(thirdAxis, dot(thirdRim, thirdAxis)))),
  thirdV = cross(thirdAxis, thirdU);
const thirdPoint = (height: number, radialDistance = 0, phi = 0): V =>
  add(
    third.position,
    mul(
      add(
        mul(thirdAxis, height),
        mul(
          add(mul(thirdU, Math.cos(phi)), mul(thirdV, Math.sin(phi))),
          radialDistance,
        ),
      ),
      thirdR,
    ),
  );
function winding(p: P, at: V) {
  let total = 0;
  for (let k = 0; k < m.index.length; k += 3) {
    const a = sub(read(p, m.index[k]), at),
      b = sub(read(p, m.index[k + 1]), at),
      c = sub(read(p, m.index[k + 2]), at);
    const A = len(a),
      B = len(b),
      C = len(c);
    total +=
      2 *
      Math.atan2(
        dot(a, cross(b, c)),
        A * B * C + dot(a, b) * C + dot(b, c) * A + dot(c, a) * B,
      );
  }
  return total / (4 * Math.PI);
}
function thirdAirGuard(p: P) {
  let closestFourth = Infinity;
  for (const [f, id] of m.faceIds.entries()) {
    if (!id.startsWith(ns)) continue;
    for (let j = 0; j < 3; j++)
      closestFourth = Math.min(
        closestFourth,
        dot(axis, sub(read(p, m.index[3 * f + j]), origin)),
      );
  }
  // The whole prior annular air region (h=.86..1.72, r=.22..60)
  // and central passage above the included tip (h=1.28..1.72) are
  // inside this enclosing cylinder. Its support opposite the fourth
  // shell is analytic; vertex bounds extend to every new triangle.
  const projectedAxis = dot(axis, thirdAxis);
  const upper =
    dot(axis, sub(third.position, origin)) +
    thirdR *
      (Math.max(0.86 * projectedAxis, 1.72 * projectedAxis) +
        0.6 * Math.hypot(dot(axis, thirdU), dot(axis, thirdV)));
  const separation = closestFourth - upper;
  assert.ok(
    separation > 0.3,
    "fourth body intrudes into the certified third air bound",
  );
  return separation;
}
test("third open annulus and above-stigma path survive the actual fourth graft in both precision encodings", (t) => {
  for (const p of [m.referencePosition, m.position]) {
    const separation = thirdAirGuard(p);
    assert.ok(
      Math.abs(winding(p, thirdPoint(0.16)) - 1) < 1e-9,
      "third retained base tissue missing",
    );
    for (const at of [
      ...[0.87, 1.076, 1.235, 1.69].flatMap((height) =>
        [0.22, 0.6].flatMap((r) =>
          [0.21, 2.49, 4.35].map((phi) => thirdPoint(height, r, phi)),
        ),
      ),
      ...[1.28, 1.31, 1.68].map((height) => thirdPoint(height)),
    ])
      assert.ok(
        Math.abs(winding(p, at)) < 1e-9,
        "third annular or axial air was obstructed",
      );
    t.diagnostic(
      JSON.stringify({
        type: p.constructor.name,
        thirdAirSeparation: separation,
        annularAndAxialWitnesses: 27,
      }),
    );
    const intruded = p.slice();
    intruded.set(
      thirdPoint(1.05, 0.41, 0.21),
      3 * part.corolla.petals[2].top.at(-1)![3],
    );
    assert.throws(
      () => thirdAirGuard(intruded),
      /intrudes into the certified third air bound/,
    );
  }
});
test("one outward shell, correct tissue orientation and one preserved mount in both precisions", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(JSON.stringify({ type: p.constructor.name, ...shell(p) }));
});
test("five independently folded blades alternate with the calyx around a true open tube", (t) => {
  for (const p of [m.referencePosition, m.position])
    t.diagnostic(
      JSON.stringify({ type: p.constructor.name, ...form(p), air: throat(p) }),
    );
});
test("wrong owner, reversed neck, collapsed skin and plugged tube are rejected", () => {
  const f = m.faceIds.indexOf(ns + "receptacle/f/neck/0/0");
  assert.ok(f > 0);
  const owners = m.faceOwners.slice();
  owners[f] = "other";
  assert.throws(() => shell(m.position, m.index, owners), /unowned/);
  const idx = m.index.slice();
  [idx[3 * f], idx[3 * f + 1]] = [idx[3 * f + 1], idx[3 * f]];
  assert.throws(() => shell(m.position, idx), /duplicate|wrong seam|unpaired/);
  const b = part.corolla.petals[0],
    p = m.position.slice();
  p.set(read(p, b.back[8][3]), 3 * b.top[8][3]);
  assert.throws(() => form(p), /thickness/);
  const plug = m.position.slice();
  plug.set(add(origin, mul(axis, radius)), 3 * part.proofFloor.center);
  assert.throws(() => throat(plug), /plugged throat/);
});
