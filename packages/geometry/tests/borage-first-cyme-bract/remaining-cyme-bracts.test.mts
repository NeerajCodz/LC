import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildBorageFirstCymeBract,
  graftBorageRemainingCymeBracts,
} from "../../src/borage/first-cyme-bract/index.mjs";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../../src/borage/rooted-fork/path.mjs";

const parent = buildBorageFirstCymeBract();
const mesh = graftBorageRemainingCymeBracts(parent);
const axisId = "borage-preview/stalk/0";
const nv = parent.vertexIds.length, nf = parent.faceIds.length;
const seats = [
  { station: 0.30, stalk: 8, tag: "distal", side: 6, fork: parent.secondFork, collar: "borage-fork/collar/0-2" },
  { station: 0.46, stalk: 9, tag: "middle", side: 7, fork: parent.middleCyme.branches[0], collar: "borage-fork/collar/0-3" },
] as const;
const cuts = seats.map(({ tag, side }) => [10, 11].flatMap((row) =>
  ["a", "b"].map((half) => `${axisId}/f/${tag}/${row}/${side}/${half}`),
));
const slots = cuts.map((ids) => ids.map((id) => parent.faceIds.indexOf(id)));
function rimIds({ tag, side }: typeof seats[number]) {
  return [[9, side], [9, side + 1], [10, side + 1], [11, side + 1], [11, side], [10, side]]
    .map(([row, sector]) => `${axisId}/v/${tag}/${row}/${sector}`);
}
const patches = mesh.remainingCymeBracts.map((bract, k) => ({
  ...bract,
  seat: seats[k],
  faces: mesh.faceOwners.flatMap((owner, f) => owner === bract.owner ? [f] : []),
}));

type Positions = Float64Array | Float32Array;
const at = (p: Positions, i: number): Vec => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const tri = (p: Uint16Array, f: number): Vec => [p[3 * f], p[3 * f + 1], p[3 * f + 2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec) => Math.hypot(...a);
const norm2 = (a: Vec) => dot(a, a);

function surface({ vertexIds, vertexOwners, faceIds, faceOwners, position, referencePosition, index, ...records }: typeof parent) {
  return { vertexIds, vertexOwners, faceIds, faceOwners, position, referencePosition, index, records };
}
function bytes(p: Positions, n: number) {
  return Buffer.from(p.buffer, p.byteOffset, n * p.BYTES_PER_ELEMENT);
}

test("only the eight pinned wall faces change; the static stage and .14 proof remain intact", () => {
  const { remainingCymeBracts, ...assembled } = mesh;
  const fresh = surface(assembled);
  const old = surface(parent);
  assert.deepEqual(fresh.records, old.records);
  assert.equal(mesh.vertexIds.length, 46_948);
  assert.equal(mesh.faceIds.length, 93_892);
  assert.deepEqual(mesh.vertexIds.slice(0, nv), parent.vertexIds);
  assert.deepEqual(mesh.vertexOwners.slice(0, nv), parent.vertexOwners);
  assert.equal(new Set(mesh.vertexIds).size, mesh.vertexIds.length);
  assert.equal(new Set(mesh.faceIds).size, mesh.faceIds.length);
  for (const key of ["position", "referencePosition"] as const) {
    const n = old[key].length;
    assert.equal(fresh[key].length, 3 * fresh.vertexIds.length);
    assert.ok(bytes(fresh[key], n).equals(bytes(old[key], n)), `changed inherited ${key} bytes`);
  }
  assert.equal(mesh.index.length, 3 * mesh.faceIds.length);
  assert.equal(mesh.vertexOwners.length, mesh.vertexIds.length);
  assert.equal(mesh.faceOwners.length, mesh.faceIds.length);

  const frames = borageFrames();
  assert.equal(remainingCymeBracts.length, seats.length);
  const replace = new Map<number, string>();
  const retired = new Set(cuts.flat());
  for (const [k, bract] of remainingCymeBracts.entries()) {
    const { station, stalk, fork } = seats[k];
    assert.equal(bract.owner, `borage-original/cyme/bract/${k + 1}`);
    assert.equal(bract.axisOwner, axisId);
    assert.equal(bract.source.axisT, station);
    assert.equal(bract.source.id, `borage-preview/stalk/${stalk}`);
    assert.deepEqual(bract.source, frames.bracts[k + 1]);
    assert.deepEqual(fork.root, { axisT: station, position: bract.source.points[0] });
    assert.deepEqual(bract.source.points[0], frames.pedicels[k + 1].points[0]);
    assert.deepEqual(bract.retiredFaceIds, cuts[k]);
    slots[k].forEach((f) => {
      assert.ok(f >= 0);
      replace.set(f, bract.owner);
    });
  }
  for (const [f, id] of mesh.faceIds.entries()) {
    if (retired.has(id)) assert.fail(`retired face still present: ${id}`);
    const newOwner = replace.get(f);
    if (newOwner) assert.equal(mesh.faceOwners[f], newOwner);
    else if (f < nf && (id !== parent.faceIds[f] || mesh.faceOwners[f] !== parent.faceOwners[f] ||
      mesh.index[3 * f] !== parent.index[3 * f] || mesh.index[3 * f + 1] !== parent.index[3 * f + 1] ||
      mesh.index[3 * f + 2] !== parent.index[3 * f + 2])) assert.fail(`changed retained triangle: ${parent.faceIds[f]}`);
  }
});

test("each patch is an outward disk welded by six opposed shaft edges, not a collar or a coincident shell", (t) => {
  const allRims = new Set(parent.firstCymeBract.rim);
  for (const [k, { owner, seat, source, rim, rings, tip, faces }] of patches.entries()) {
    assert.deepEqual(rim.map((v) => mesh.vertexIds[v]), rimIds(seat));
    const collarVertices = new Set([...seat.fork.mouth, ...seat.fork.throat]);
    for (const v of rim) {
      assert.ok(v < nv && mesh.vertexOwners[v] === axisId);
      assert.ok(!allRims.has(v) && !collarVertices.has(v));
      allRims.add(v);
    }
    assert.deepEqual(slots[k].map((f) => tri(parent.index, f)),
      [[0, 1, 5], [1, 2, 5], [5, 2, 4], [2, 3, 4]].map((q) => q.map((j) => rim[j])));

    assert.equal(rings.length, 13);
    assert.ok(rings.every((ring) => ring.length === 12));
    const bladeVertices = new Set([...rings.flat(), tip]);
    assert.equal(bladeVertices.size, 157);
    for (const v of bladeVertices) assert.ok(v >= nv && mesh.vertexOwners[v] === owner);
    assert.equal(faces.length, 318);
    const seam = new Set(rim);
    const forward = new Map(rim.map((v, j) => [v, rim[(j + 1) % rim.length]]));
    const reverse = new Map(Array.from(forward, ([a, b]) => [b, a]));
    const used = new Set<number>();
    const edges = new Map<number, { a: number; b: number; uses: number }>();
    for (const f of faces) {
      const q = tri(mesh.index, f);
      for (let j = 0; j < 3; j++) {
        const a = q[j], b = q[(j + 1) % 3];
        assert.ok(seam.has(a) || bladeVertices.has(a));
        used.add(a);
        const key = Math.min(a, b) * mesh.vertexIds.length + Math.max(a, b);
        const edge = edges.get(key);
        if (edge) {
          assert.ok(edge.uses === 1 && edge.a === b && edge.b === a, `bad patch incidence: ${a} → ${b}`);
          edge.uses++;
        } else edges.set(key, { a, b, uses: 1 });
      }
    }
    assert.equal(used.size, bladeVertices.size + rim.length);
    assert.equal(used.size - edges.size + faces.length, 1);
    for (const { a, b, uses } of edges.values()) {
      if (uses === 2) continue;
      assert.equal(forward.get(a), b);
      forward.delete(a);
    }
    assert.equal(forward.size, 0);
    for (const [f, name] of mesh.faceOwners.entries()) {
      if (name === owner) continue;
      for (let j = 0; j < 3; j++) {
        const a = mesh.index[3 * f + j], b = mesh.index[3 * f + (j + 1) % 3];
        assert.ok(!bladeVertices.has(a), `foreign face shares a blade vertex: ${mesh.faceIds[f]}`);
        if (!seam.has(a) || !seam.has(b)) continue;
        assert.equal(name, axisId);
        assert.equal(reverse.get(a), b);
        reverse.delete(a);
      }
    }
    assert.equal(reverse.size, 0);

    for (const p of [mesh.referencePosition, mesh.position]) {
      const signed = ([a, b, c]: Vec) => {
        const root = source.points[0];
        return dot(sub(at(p, a), root), cross(sub(at(p, b), root), sub(at(p, c), root))) / 6;
      };
      let volume = 0, altitude = Infinity;
      for (const f of faces) {
        const q = tri(mesh.index, f);
        const [a, b, c] = q.map((v) => at(p, v));
        const u = sub(b, a), v = sub(c, b), w = sub(a, c);
        altitude = Math.min(altitude, norm(cross(u, v)) / Math.max(norm(u), norm(v), norm(w)));
        volume += signed(q);
      }
      for (const f of slots[k]) volume -= signed(tri(parent.index, f));
      const measured = `${source.axisT} ${p.constructor.name}: added signed volume=${volume}, minimum altitude=${altitude}`;
      t.diagnostic(measured);
      assert.ok(volume > 1.2e-5 && altitude > 1.5e-4, measured);
    }
  }
});

test("both emission precisions preserve the widened shoulders, flattened sections and authored tips", (t) => {
  for (const { source, rings, tip } of patches) {
    for (const p of [mesh.referencePosition, mesh.position]) {
      const spans = rings.map((ring) => {
        let width = 0, thickness = Infinity, center: Vec = [0, 0, 0];
        for (let j = 0; j < ring.length / 2; j++) {
          const a = at(p, ring[j]), b = at(p, ring[j + ring.length / 2]);
          const diameter = norm(sub(a, b));
          width = Math.max(width, diameter);
          if (diameter < thickness) {
            thickness = diameter;
            center = mul(add(a, b), 0.5);
          }
        }
        return { center, width, thickness };
      });
      const max = spans.reduce((a, b) => a.width > b.width ? a : b);
      const end = spans.at(-1)!;
      const ratio = max.thickness / max.width;
      const direction = dot(unit(sub(at(p, tip), spans[0].center)), unit(sub(source.points[2], source.points[0])));
      const tipError = norm(sub(at(p, tip), source.points[2]));
      const minThickness = Math.min(...spans.map(({ thickness }) => thickness));
      const measured = `${source.axisT} ${p.constructor.name}: width=${max.width}, thickness=${max.thickness}, ` +
        `ratio=${ratio}, minimum thickness=${minThickness}, neck width=${spans[0].width}, ` +
        `terminal width=${end.width}, direction dot=${direction}, tip error=${tipError}`;
      t.diagnostic(measured);
      assert.ok(max.width > 0.048 && max.width < 0.056 && max.thickness > 0.012, measured);
      assert.ok(max.width > 3 * spans[0].width && max.width > 7 * end.width, measured);
      assert.ok(ratio > 0.25 && ratio < 0.27 && minThickness > 0.0015, measured);
      assert.ok(direction > 0.992 && tipError < 4e-8, measured);
    }
  }
});

type Triangle = [Vec, Vec, Vec];
type Box = [Vec, Vec];
function emptyBox(): Box {
  return [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
}
function faceBox(box: Box, p: Positions, f: number) {
  const a = 3 * mesh.index[3 * f], b = 3 * mesh.index[3 * f + 1], c = 3 * mesh.index[3 * f + 2];
  for (let j = 0; j < 3; j++) {
    box[0][j] = Math.min(p[a + j], p[b + j], p[c + j]);
    box[1][j] = Math.max(p[a + j], p[b + j], p[c + j]);
  }
  return box;
}
function boxGap2(a: Box, b: Box) {
  let d2 = 0;
  for (let j = 0; j < 3; j++) d2 += Math.max(0, a[0][j] - b[1][j], b[0][j] - a[1][j]) ** 2;
  return d2;
}
function pointEdge2(p: Vec, a: Vec, b: Vec) {
  const e = sub(b, a), w = sub(p, a);
  return norm2(sub(w, mul(e, Math.max(0, Math.min(1, dot(w, e) / norm2(e))))));
}
function pointFace2(p: Vec, [a, b, c]: Triangle) {
  const ab = sub(b, a), bc = sub(c, b), ca = sub(a, c);
  const ap = sub(p, a), bp = sub(p, b), cp = sub(p, c);
  const n = cross(ab, bc);
  if (dot(cross(ab, ap), n) >= 0 && dot(cross(bc, bp), n) >= 0 && dot(cross(ca, cp), n) >= 0)
    return dot(ap, n) ** 2 / norm2(n);
  return Math.min(pointEdge2(p, a, b), pointEdge2(p, b, c), pointEdge2(p, c, a));
}
// The builder already rejects off-seam crossings. For separated triangles,
// a closest pair is vertex-to-face or an interior pair on two edges.
function triangleGap2(a: Triangle, b: Triangle) {
  let d2 = Infinity;
  for (let j = 0; j < 3; j++) {
    d2 = Math.min(d2, pointFace2(a[j], b), pointFace2(b[j], a));
    const u = sub(a[(j + 1) % 3], a[j]);
    for (let k = 0; k < 3; k++) {
      const v = sub(b[(k + 1) % 3], b[k]), n = cross(u, v), n2 = norm2(n);
      if (n2 === 0) continue;
      const w = sub(b[k], a[j]);
      const s = dot(cross(w, v), n) / n2, t = dot(cross(w, u), n) / n2;
      if (s > 0 && s < 1 && t > 0 && t < 1) d2 = Math.min(d2, dot(w, n) ** 2 / n2);
    }
  }
  return d2;
}
function nearestGap(p: Positions, local: number[], other: (owner: string) => boolean) {
  function points(f: number): Triangle {
    const [a, b, c] = tri(mesh.index, f);
    return [at(p, a), at(p, b), at(p, c)];
  }
  const bounds = emptyBox(), box = emptyBox();
  const candidates = local.map((f) => {
    const b = faceBox(emptyBox(), p, f);
    for (let j = 0; j < 3; j++) {
      bounds[0][j] = Math.min(bounds[0][j], b[0][j]);
      bounds[1][j] = Math.max(bounds[1][j], b[1][j]);
    }
    return { f, box: b, points: points(f) };
  });
  let gap2 = Infinity, pair: [number, number] = [-1, -1];
  for (const [f, owner] of mesh.faceOwners.entries()) {
    if (!other(owner) || boxGap2(bounds, faceBox(box, p, f)) >= gap2) continue;
    let q: Triangle | undefined;
    for (const a of candidates) {
      if (boxGap2(a.box, box) >= gap2) continue;
      const d2 = triangleGap2(a.points, q ??= points(f));
      if (d2 < gap2) {
        gap2 = d2;
        pair = [a.f, f];
      }
    }
  }
  return { gap: Math.sqrt(gap2), pair: pair.map((f) => mesh.faceIds[f]).join(" ↔ ") };
}

test("both streams preserve distal padding and a separate gap from the adjacent pedicel collar", (t) => {
  for (const { owner, seat, rim, rings, tip, faces } of patches) {
    const distal = new Set([...rings.slice(6).flat(), tip]);
    const neck = new Set([...rim, ...rings.slice(0, 2).flat()]);
    const distalFaces = faces.filter((f) => tri(mesh.index, f).every((v) => distal.has(v)));
    const neckFaces = faces.filter((f) => tri(mesh.index, f).every((v) => neck.has(v)));
    for (const p of [mesh.referencePosition, mesh.position]) {
      const padding = nearestGap(p, distalFaces, (id) => id !== owner);
      const collar = nearestGap(p, neckFaces, (id) => id === seat.collar);
      const measured = `${seat.station} ${p.constructor.name}: distal gap=${padding.gap} (${padding.pair}); ` +
        `neck-to-collar gap=${collar.gap} (${collar.pair}), authored units`;
      t.diagnostic(measured);
      assert.ok(Number.isFinite(padding.gap) && padding.gap > 0.002, measured);
      assert.ok(Number.isFinite(collar.gap) && collar.gap > 0, measured);
    }
  }
});

test("the graft refuses flipped cuts, foreign ownership and collar or moved-pin substitutions", () => {
  const faceOwners = parent.faceOwners.slice();
  faceOwners[slots[1][0]] = seats[1].collar;
  assert.throws(() => graftBorageRemainingCymeBracts({ ...parent, faceOwners }), /No safe indexed/);

  const index = parent.index.slice(), i = 3 * slots[0][0];
  [index[i], index[i + 1]] = [index[i + 1], index[i]];
  assert.throws(() => graftBorageRemainingCymeBracts({ ...parent, index }), /No safe indexed/);

  const nearThird = parent.vertexIds.indexOf(rimIds(seats[1])[0]);
  const [branch, ...other] = parent.middleCyme.branches;
  const branches = [{ ...branch, mouth: [...branch.mouth, nearThird] }, ...other];
  const middleCyme = { ...parent.middleCyme, branches };
  assert.throws(() => graftBorageRemainingCymeBracts({ ...parent, middleCyme }), /No safe indexed/);

  const position = parent.position.slice();
  position[3 * nearThird] += 0.0001;
  assert.throws(() => graftBorageRemainingCymeBracts({ ...parent, position }), /No safe indexed/);
});
