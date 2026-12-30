import assert from "node:assert/strict";
import { test } from "node:test";
import { pointAt, verifyBractContacts } from "../../src/borage/first-cyme-bract/contacts.mjs";
import {
  buildBorageReferenceYoungHead,
  isBorageReferenceYoungBristleFace,
} from "../../src/borage/reference-head/young.mjs";
import { add, cross, mul, sub, type Vec } from "../../src/borage/rooted-fork/path.mjs";
import { assertOutward, indexedCarrier } from "../borage-reference-shoot/indexed-carrier.mjs";

const head = buildBorageReferenceYoungHead();
const { mountRim, sepalTips, corollaAperture, index, faceRoles, faceIds } = head;
type Position = Float64Array | Float32Array;
const encodings = [head.referencePosition, head.position];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function hits(position: Position, origin: Vec, direction: Vec) {
  const found: { role: (typeof faceRoles)[number]; distance: number; sign: number }[] = [];
  for (const [f, role] of faceRoles.entries()) {
    const a = pointAt(position, index[3 * f]);
    const b = pointAt(position, index[3 * f + 1]);
    const c = pointAt(position, index[3 * f + 2]);
    const normal = cross(sub(b, a), sub(c, a));
    const facing = dot(normal, direction);
    if (Math.abs(facing) < 1e-14) continue;
    const distance = dot(normal, sub(a, origin)) / facing;
    if (!(distance > 0)) continue;
    const p = add(origin, mul(direction, distance));
    if (
      dot(normal, cross(sub(b, a), sub(p, a))) >= -1e-20 &&
      dot(normal, cross(sub(c, b), sub(p, b))) >= -1e-20 &&
      dot(normal, cross(sub(a, c), sub(p, c))) >= -1e-20
    ) found.push({ role, distance, sign: Math.sign(facing) });
  }
  return found.sort((a, b) => a.distance - b.distance);
}

const axialRay = (phase: number): Vec => [Math.cos(phase), 0, -Math.sin(phase)];

test("one outward indexed surface has only the ordered 24-pin base loop available for grafting", () => {
  assert.equal(mountRim.length, 24);
  assert.equal(new Set(mountRim).size, mountRim.length);
  const n = head.vertexIds.length;
  const closed = new Uint16Array(index.length + 3 * mountRim.length);
  closed.set(index);
  for (const [k, a] of mountRim.entries())
    closed.set([n, mountRim[(k + 1) % mountRim.length], a], index.length + 3 * k);
  const topology = indexedCarrier(closed, n + 1);
  topology.assertConnected();
  assert.equal(n + 1 - topology.edges.size + closed.length / 3, 2, "genus zero after closing only the inlet");
  for (const p of encodings) {
    for (const [k, v] of mountRim.entries()) {
      const [x, y, z] = pointAt(p, v);
      const [u, , w] = axialRay((2 * Math.PI * k) / mountRim.length);
      assert.equal(y, 0);
      assert.ok(Math.hypot(x - 0.0036 * u, z - 0.0036 * w) < 2e-10);
    }
    const coordinates = new Float64Array(p.length + 3);
    coordinates.set(p);
    assertOutward(closed, coordinates);
  }
});

test("the normalized sheath is elongated with five separate, returned tips beyond its included corolla", () => {
  for (const p of encodings) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      minX = Math.min(minX, p[i]);
      maxX = Math.max(maxX, p[i]);
      minY = Math.min(minY, p[i + 1]);
      maxY = Math.max(maxY, p[i + 1]);
      minZ = Math.min(minZ, p[i + 2]);
      maxZ = Math.max(maxZ, p[i + 2]);
    }
    assert.equal(minY, 0);
    assert.ok(maxY > 0.051 && maxY < 0.053, `axial profile ${maxY}`);
    for (const width of [maxX - minX, maxZ - minZ])
      assert.ok(width > 0.0185 && width < 0.0215, `transverse profile ${width}`);

    assert.equal(sepalTips.length, 5);
    const owners = new Set(sepalTips.map((v) => head.vertexOwners[v]));
    assert.equal(owners.size, 5);
    const distal = Math.min(...sepalTips.map((v) => p[3 * v + 1]));
    assert.ok(distal > 0.05);
    for (const v of corollaAperture)
      assert.ok(p[3 * v + 1] < distal - 0.005, "the inner lip is included, not protruding");
    for (const [k, a] of sepalTips.entries()) {
      for (const b of sepalTips.slice(k + 1))
        assert.ok(Math.hypot(...sub(pointAt(p, a), pointAt(p, b))) > 0.004, "separate tip locations");
      const roles = new Set();
      for (let i = 0; i < index.length; i++) {
        if (index[i] !== a) continue;
        const f = Math.floor(i / 3);
        assert.equal(head.faceOwners[f], head.vertexOwners[a], "tip belongs only to its own sepal");
        roles.add(faceRoles[f]);
      }
      assert.deepEqual(roles, new Set(["sepal-outer", "sepal-rib", "sepal-margin", "sepal-inner"]));
    }
  }
});

test("rays distinguish exterior rooting charts, real intersepal slots, and the unobstructed recessed aperture", () => {
  for (const p of encodings) {
    const neck = hits(p, [0.0001, 0.003, 0.00012], axialRay(0.05));
    assert.deepEqual(neck.map(({ role }) => role), ["receptacle-outer"]);
    assert.ok(isBorageReferenceYoungBristleFace(neck[0].role));
    const top = hits(p, [0.0014, 0.054, 0.00095], [0, -1, 0]);
    assert.deepEqual(top.map(({ role }) => role), ["chamber-floor"], "no distal plug in the aperture");
    assert.ok(top[0].distance > 0.04, "floor remains deep in the chamber");
    assert.ok(!isBorageReferenceYoungBristleFace(top[0].role));

    for (let k = 0; k < 5; k++) {
      const phase = (2 * Math.PI * k) / 5 + 0.025;
      const pale = hits(p, [0.00028, 0.022, 0.00021], axialRay(phase));
      assert.deepEqual(pale.map(({ role }) => role), ["corolla-return", "corolla-pale"]);
      const slots = hits(p, [0.001, 0.037, 0.001], axialRay(phase));
      assert.deepEqual(slots.map(({ role }) => role), ["corolla-return", "corolla-blue"]);
      assert.ok(slots.every(({ role }) => !isBorageReferenceYoungBristleFace(role)));

      const sheath = hits(p, [0.001, 0.037, 0.001], axialRay(phase + Math.PI / 5));
      assert.equal(sheath.length, 4);
      assert.deepEqual(sheath.map(({ role }) => role).slice(0, 3), ["corolla-return", "corolla-blue", "sepal-inner"]);
      assert.deepEqual(sheath.map(({ sign }) => sign), [-1, 1, -1, 1], "finite wall thickness on both tissues");
      assert.ok(sheath[2].distance - sheath[1].distance > 0.00075, "air remains between calyx and corolla");
      assert.ok(sheath[3].distance - sheath[2].distance > 0.0005, "not a coincident sepal lining");
      assert.deepEqual(sheath.map(({ role }) => isBorageReferenceYoungBristleFace(role)), [false, false, false, true]);
    }
  }
  for (const role of ["sepal-margin", "calyx-sinus", "calyx-seat", "corolla-lip"] as const)
    assert.ok(!isBorageReferenceYoungBristleFace(role));
});

test("every bud triangle admits only its actual indexed contacts in Float64 and emitted Float32", () => {
  verifyBractContacts(head.referencePosition, head.position, index, faceIds, [...faceIds.keys()]);
});
