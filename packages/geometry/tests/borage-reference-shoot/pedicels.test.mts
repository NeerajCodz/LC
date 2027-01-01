import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageReferenceShoot } from "../../src/borage/reference-shoot/index.mjs";
import { referencePedicels } from "../../src/borage/reference-shoot/inflorescences.mjs";
import { buildBorageReferencePedicels } from "../../src/borage/reference-shoot/pedicels.mjs";
import { add, cross, mul, reject, sub, unit, type Vec } from "../../src/borage/rooted-fork/path.mjs";
import { assertOutward, indexedCarrier } from "./indexed-carrier.mjs";

const shoot = buildBorageReferenceShoot();
const mesh = buildBorageReferencePedicels(shoot, referencePedicels);
const sides = 24;
const point = (p: Float64Array | Float32Array, i: number): Vec => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const center = (p: Float64Array | Float32Array, ring: readonly number[]) =>
  mul(ring.reduce((sum, i) => add(sum, point(p, i)), [0, 0, 0] as Vec), 1 / ring.length);
const distance = (p: Vec, q: Vec) => Math.hypot(...sub(p, q));

function assertNear(a: Vec, b: Vec, epsilon: number, label: string) {
  assert.ok(distance(a, b) <= epsilon, `${label}: ${a} is not within ${epsilon} of ${b}`);
}

test("each parent disk is replaced without changing retained faces or the ordered carrier welds and proof fans", () => {
  const retired = new Map<string, string>();
  for (const { id, root } of mesh.pedicels) for (const f of root.retiredFaceIds) {
    assert.ok(!retired.has(f), `${id} overlaps ${retired.get(f)} at ${f}`);
    assert.ok(f.startsWith(`${root.parentOwner}/f/wall/`), `${id} cut ray left its parent wall`);
    retired.set(f, id);
  }
  const originalVertex = new Map(shoot.vertexIds.map((id, v) => [id, v]));
  const finalFace = new Map(mesh.faceIds.map((id, f) => [id, f]));
  let previous = -1;
  for (const [f, id] of shoot.faceIds.entries()) {
    const after = finalFace.get(id);
    if (retired.has(id)) {
      assert.equal(after, undefined, `${id} has no buried wall`);
      retired.delete(id);
      continue;
    }
    assert.ok(after !== undefined && after > previous, `${id} moved or was lost`);
    previous = after;
    assert.equal(mesh.faceOwners[after], shoot.faceOwners[f]);
    for (let j: number = 0; j < 3; j++) {
      const a: number = shoot.index[3 * f + j];
      const b: number = mesh.index[3 * after + j];
      assert.equal(originalVertex.get(mesh.vertexIds[b]), a, `${id} retained ordered corner ${j}`);
      assertNear(point(mesh.referencePosition, b), point(shoot.referencePosition, a), 0, id);
    }
  }
  assert.equal(retired.size, 0, "every retired wall ID existed on the original cyme");
  assert.deepEqual(mesh.attachments.map((a) => ({ ...a, mouth: a.mouth.map((i) => mesh.vertexIds[i]), throat: a.throat.map((i) => mesh.vertexIds[i]) })),
    shoot.attachments.map((a) => ({ ...a, mouth: a.mouth.map((i) => shoot.vertexIds[i]), throat: a.throat.map((i) => shoot.vertexIds[i]) })));
  assert.deepEqual(mesh.ports.map((p) => ({ ...p, rim: p.rim.map((i) => mesh.vertexIds[i]), center: mesh.vertexIds[p.center] })),
    shoot.ports.map((p) => ({ ...p, rim: p.rim.map((i) => shoot.vertexIds[i]), center: shoot.vertexIds[p.center] })));
  assert.deepEqual(mesh.cymes.map((c) => c.landmark.map((i) => mesh.vertexIds[i])),
    shoot.cymes.map((c) => c.landmark.map((i) => shoot.vertexIds[i])));
});

test("every actual mount is one open 24-pin boundary and both root seams weld with opposite indexed incidence", () => {
  const { index, referencePosition, vertexIds, faceOwners, pedicels } = mesh;
  assert.equal(new Set(vertexIds).size, vertexIds.length);
  assert.equal(new Set(mesh.faceIds).size, faceOwners.length);
  const FanIndex = index instanceof Uint32Array || vertexIds.length + pedicels.length > 0x10000 ? Uint32Array : Uint16Array;
  const closed = new FanIndex(index.length + 3 * sides * pedicels.length);
  closed.set(index);
  let corner = index.length;
  for (const [n, { mount }] of pedicels.entries()) for (const [k, a] of mount.rim.entries()) {
    closed[corner++] = vertexIds.length + n;
    closed[corner++] = a;
    closed[corner++] = mount.rim[(k + 1) % sides];
  }
  // Temporary fans are topology witnesses only; they do not exist in mesh.
  const vertexCount = vertexIds.length + pedicels.length;
  const topology = indexedCarrier(closed, vertexCount);
  topology.assertConnected();
  assert.equal(vertexCount - topology.edges.size + closed.length / 3, 2, "each stalk is a disk replacement");
  for (const p of [referencePosition, mesh.position]) {
    const q = new (p instanceof Float64Array ? Float64Array : Float32Array)(3 * vertexCount);
    q.set(p);
    for (const [n, { mount }] of pedicels.entries()) q.set(mount.center, 3 * (vertexIds.length + n));
    assertOutward(closed, q);
  }
  function seam(ring: readonly number[], expectedForward: string | undefined, expectedReverse: string, record: Set<number>) {
    assert.equal(ring.length, sides);
    assert.equal(new Set(ring).size, sides);
    for (const [k, a] of ring.entries()) {
      const b = ring[(k + 1) % sides];
      assert.ok(a < vertexIds.length && b < vertexIds.length);
      const key = topology.key(a, b), edge = topology.edges.get(key)!;
      const [forward, reverse] = a < b ? [edge.forward!, edge.reverse!] : [edge.reverse!, edge.forward!];
      assert.equal(faceOwners[topology.faceAt(forward)], expectedForward);
      assert.equal(faceOwners[topology.faceAt(reverse)], expectedReverse);
      if (expectedForward === undefined) assert.ok(forward >= index.length, "actual mount edge is open");
      assert.ok(!record.has(key), "no seam doubles as another root or mount");
      record.add(key);
    }
  }
  const recorded = new Set<number>();
  for (const { root, mount, owner } of pedicels) {
    seam(root.mouth, root.collarOwner, root.parentOwner, recorded);
    seam(root.throat, owner, root.collarOwner, recorded);
    seam(mount.rim, undefined, owner, recorded);
  }
});

test("all sprays carry authored curved, thin shafts with correctly handed, distinctly sized head inlets", () => {
  const { pedicels, referencePosition, position } = mesh;
  assert.deepEqual(pedicels.map(({ id }) => id), referencePedicels.map(({ id }) => id));
  assert.deepEqual(new Set(pedicels.map(({ cymeId }) => cymeId)), new Set(shoot.cymes.map(({ id }) => id)));
  for (const { id } of shoot.cymes) {
    const stages = new Set(pedicels.filter(({ cymeId }) => cymeId === id).map(({ site }) => site.stage));
    assert.deepEqual(stages, new Set(id === "crown-left" ? ["mature"] : ["mature", "bud"]), `${id} stages`);
  }
  for (const { id, sections, root, mount, site } of pedicels) {
    assert.deepEqual(sections[0], root.throat);
    assert.deepEqual(sections.at(-1), mount.rim);
    assertNear(mount.center, site.controls.at(-1)!, 0, `${id} mount landmark`);
    assertNear(mount.axis, unit(site.axis), 1e-12, `${id} terminal tangent`);
    assertNear(cross(mount.u, mount.axis), mul(mount.v, -1), 1e-12, `${id} proper head-frame handedness`);
    const mature = site.stage === "mature";
    assert.ok(mature ? mount.radius >= 0.008 && mount.radius <= 0.0115 : mount.radius === 0.0036, `${id} inlet caliber`);
    const flareBands = mature ? 4 : 2;
    const neck = sections.length - flareBands - 1;
    assert.ok(neck > 1, `${id} has a separate exposed run and terminal flare`);
    for (const p of [referencePosition, position]) {
      const start = center(p, sections[0]), end = center(p, sections[neck]);
      const chord = unit(sub(end, start));
      let deviation = 0;
      for (let row = 0; row <= neck; row++) {
        const ring = sections[row];
        deviation = Math.max(deviation, Math.hypot(...reject(sub(center(p, ring), start), chord)));
        for (let k = 0; k < sides / 2; k++) {
          const diameter = distance(point(p, ring[k]), point(p, ring[k + sides / 2]));
          assert.ok(diameter >= 0.00539 && diameter <= 0.00721, `${id} exposed core diameter ${diameter} H`);
        }
      }
      assert.ok(deviation > 0.00035, `${id} exposed run cannot be a straight chord`);
      for (const [k, v] of mount.rim.entries()) {
        const angle = 2 * Math.PI * k / sides;
        const expected = add(mount.center, add(mul(mount.u, mount.radius * Math.cos(angle)), mul(mount.v, mount.radius * Math.sin(angle))));
        assertNear(point(p, v), expected, 6e-8, `${id} mount phase pin ${k}`);
      }
    }
  }
});

test("a proof cap, overlapping disks, and an exposed return through the parent are refused", () => {
  const sample = referencePedicels[0];
  assert.throws(() => buildBorageReferencePedicels(shoot, [{ ...sample, station: 1 }]), /Unsuitable Borage pedicel seat.*inside the cyme/);
  assert.throws(() => buildBorageReferencePedicels(shoot, [sample, { ...sample, id: "duplicate-window" }]), /duplicate-window.*overlaps another seat/);
  const pedicel = mesh.pedicels.find(({ id }) => id === sample.id)!;
  const mouth = center(mesh.referencePosition, pedicel.root.mouth);
  const throat = center(mesh.referencePosition, pedicel.root.throat);
  const back = unit(sub(mouth, throat));
  const throughParent = add(mouth, mul(back, 0.021));
  assert.throws(() => buildBorageReferencePedicels(shoot, [{
    ...sample, id: "through-parent", controls: [pedicel.mount.center, throughParent], axis: back,
  }]), /Forbidden Borage bract contact.*through-parent/);
});
