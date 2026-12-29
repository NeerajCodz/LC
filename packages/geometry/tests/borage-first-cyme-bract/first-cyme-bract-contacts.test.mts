import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyBractContacts } from "../../src/borage/first-cyme-bract/contacts.mjs";
import { buildBorageFirstCymeBract } from "../../src/borage/first-cyme-bract/index.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../../src/borage/rooted-fork/path.mjs";

const mesh = buildBorageFirstCymeBract();
const { owner, rings } = mesh.firstCymeBract;
const fresh = mesh.faceOwners.flatMap((id, f) => id === owner ? [f] : []);
const at = (p: Float32Array | Float64Array, v: number): Vec => [p[3 * v], p[3 * v + 1], p[3 * v + 2]];
const corners = (f: number) => mesh.index.subarray(3 * f, 3 * f + 3);
const under = mesh.faceIds.indexOf(`${owner}/f/blade/7/3/a`);
const foreign = mesh.faceOwners.findIndex((id) => id.startsWith("borage-original/cluster/4/"));

function replaceForeignTriangle(points: Vec[], source: Float32Array | Float64Array) {
  const coordinates = new (source instanceof Float32Array ? Float32Array : Float64Array)(source.length + 9);
  coordinates.set(source);
  for (const [i, p] of points.entries()) coordinates.set(p, source.length + 3 * i);
  return coordinates;
}

test("a true off-seam interior crossing is refused independently in Float64 and Float32", () => {
  assert.ok(under >= 0 && foreign >= 0);
  const index = mesh.index.slice();
  const nv = mesh.vertexIds.length;
  index.set([nv, nv + 1, nv + 2], 3 * foreign);
  for (const overflow of ["Float64Array", "Float32Array"]) {
    const p = overflow === "Float64Array" ? mesh.referencePosition : mesh.position;
    const [i, j, k] = corners(under);
    const a = at(p, i), b = at(p, j), c = at(p, k);
    const toward = unit(sub(b, a));
    const normal = unit(cross(sub(b, a), sub(c, a)));
    const center = mul(add(add(a, b), c), 1 / 3);
    // The median of this inserted triangle crosses the target exactly at its
    // interior centroid. No index is shared with the real blade triangle.
    const low = add(center, mul(normal, -0.002));
    const points = [add(center, mul(normal, 0.002)), add(low, mul(toward, -0.0003)), add(low, mul(toward, 0.0003))];
    const original = Array.from(corners(foreign), (v) => at(mesh.referencePosition, v));
    const reference = new Float64Array(replaceForeignTriangle(overflow === "Float64Array" ? points : original, mesh.referencePosition));
    const emitted = new Float32Array(replaceForeignTriangle(overflow === "Float32Array" ? points : original, mesh.position));
    assert.throws(
      () => verifyBractContacts(reference, emitted, index, mesh.faceIds, fresh),
      new RegExp(`Forbidden Borage bract contact \\(${overflow}\\).*${mesh.faceIds[foreign]}`),
    );
  }
});

test("an exactly coincident but non-indexed contact is not a weld", () => {
  const index = mesh.index.slice(), nv = mesh.vertexIds.length;
  index.set([nv, nv + 1, nv + 2], 3 * foreign);
  const clone = (p: Float32Array | Float64Array) => replaceForeignTriangle(Array.from(corners(under), (v) => at(p, v)), p);
  assert.throws(
    () => verifyBractContacts(new Float64Array(clone(mesh.referencePosition)), new Float32Array(clone(mesh.position)), index, mesh.faceIds, fresh),
    /Forbidden Borage bract contact/,
  );
});

test("distal blade has a positive clearance bound from every retained face in both streams", (t) => {
  const distalVertices = new Set([...rings.slice(6).flat(), mesh.firstCymeBract.tip]);
  function box(p: Float32Array | Float64Array, face: number) {
    const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity];
    for (const i of corners(face)) {
      for (let k = 0; k < 3; k++) {
        const x = p[3 * i + k];
        lo[k] = Math.min(lo[k], x);
        hi[k] = Math.max(hi[k], x);
      }
    }
    return { lo, hi };
  }
  type Box = ReturnType<typeof box>;
  function separation(a: Box, b: Box) {
    return Math.max(0, ...a.lo.map((x, k) => Math.max(x - b.hi[k], b.lo[k] - a.hi[k])));
  }
  for (const p of [mesh.referencePosition, mesh.position]) {
    const distal = fresh.filter((f) => corners(f).every((v) => distalVertices.has(v))).map((f) => box(p, f));
    const bounds = distal.reduce((a, b) => {
      for (let k = 0; k < 3; k++) {
        a.lo[k] = Math.min(a.lo[k], b.lo[k]);
        a.hi[k] = Math.max(a.hi[k], b.hi[k]);
      }
      return a;
    }, { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] } as Box);
    let gap = Infinity;
    for (const [f, id] of mesh.faceOwners.entries()) {
      if (id === owner) continue;
      const b = box(p, f);
      if (separation(bounds, b) >= gap) continue;
      for (const a of distal) gap = Math.min(gap, separation(a, b));
    }
    assert.ok(gap > 0.002 && gap < Infinity, `distal clearance ${gap}`);
    t.diagnostic(`${p.constructor.name} distal clearance ≥ ${gap}, authored units`);
  }
});
