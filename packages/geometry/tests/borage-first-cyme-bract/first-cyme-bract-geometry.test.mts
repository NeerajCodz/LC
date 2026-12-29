import assert from "node:assert/strict";
import { test } from "node:test";
import { graftBorageFirstCymeBract } from "../../src/borage/first-cyme-bract/index.mjs";
import { borageFrames } from "../../src/borage/legacy-corolla-preview/cyme.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../../src/borage/rooted-fork/path.mjs";
import { buildBorageSixthYoungPads } from "../../src/borage/sixth-young-pads/index.mjs";

const prior = buildBorageSixthYoungPads();
const mesh = graftBorageFirstCymeBract(prior);
const { owner, axisOwner, source, rim, rings, tip } = mesh.firstCymeBract;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const at = (p: Float32Array | Float64Array, i: number): Vec => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
const tri = (index: Uint16Array, f: number) => index.subarray(3 * f, 3 * f + 3);

const trueRetired = ["12/7/a", "12/7/b", "13/7/a", "13/7/b"].map((id) => `borage-preview/stalk/0/f/wall/${id}`);

function prefixBytes(a: Float32Array | Float64Array, n: number) {
  return Buffer.from(a.buffer, a.byteOffset, n * a.BYTES_PER_ELEMENT);
}

test("only the four named .14 cyme triangles are replaced; all inherited vertices and anatomical records stay in place", () => {
  const { firstCymeBract, vertexIds, vertexOwners, faceIds, faceOwners, index, position, referencePosition, ...records } = mesh;
  const {
    vertexIds: oldVertexIds, vertexOwners: oldVertexOwners, faceIds: oldFaceIds, faceOwners: oldFaceOwners,
    index: oldIndex, position: oldPosition, referencePosition: oldReference, ...oldRecords
  } = prior;
  assert.deepEqual(records, oldRecords);
  assert.deepEqual(firstCymeBract.retiredFaceIds, trueRetired);
  assert.deepEqual(vertexIds.slice(0, oldVertexIds.length), oldVertexIds);
  assert.deepEqual(vertexOwners.slice(0, oldVertexOwners.length), oldVertexOwners);
  assert.deepEqual(prefixBytes(position, oldPosition.length), prefixBytes(oldPosition, oldPosition.length));
  assert.deepEqual(prefixBytes(referencePosition, oldReference.length), prefixBytes(oldReference, oldReference.length));
  for (const [f, id] of oldFaceIds.entries()) {
    if (trueRetired.includes(id)) {
      assert.equal(faceOwners[f], owner);
      assert.ok(!faceIds.includes(id));
    } else if (faceIds[f] !== id || faceOwners[f] !== oldFaceOwners[f] ||
      tri(index, f).some((v, k) => v !== oldIndex[3 * f + k])) {
      assert.fail(`Unrelated triangle changed in slot ${f}: ${id}`);
    }
  }
  assert.ok(faceOwners.slice(oldFaceIds.length).every((id) => id === owner));
  assert.ok(vertexOwners.slice(oldVertexIds.length).every((id) => id === owner));
  assert.equal(new Set(vertexIds).size, vertexIds.length);
  assert.equal(new Set(faceIds).size, faceIds.length);
  const frames = borageFrames();
  assert.equal(source.axisT, 0.14);
  assert.deepEqual(source.points[0], frames.pedicels[0].points[0]);
  assert.deepEqual([source, ...firstCymeBract.unmeshedBracts], frames.bracts);
  assert.ok(frames.bracts.every(({ id }) => !faceOwners.includes(id)));
});

test("the positive-volume blade is rooted through exactly six opposed real cyme wall half-edges", (t) => {
  const seam = new Set(rim);
  assert.deepEqual(rim.map((v) => mesh.vertexIds[v]), ["11/7", "11/8", "12/8", "13/8", "13/7", "12/7"].map((id) => `${axisOwner}/v/${id}`));
  assert.ok(rim.every((v) => !prior.mouth.includes(v) && !prior.throat.includes(v)));
  const edgeUses = new Map<number, { a: number; b: number; uses: number }>();
  const retained = new Map(rim.map((a, i) => [rim[(i + 1) % rim.length], a]));
  const seenNewRim = new Set<number>();
  const added: number[] = [];
  for (const [f, name] of mesh.faceOwners.entries()) {
    const q = tri(mesh.index, f);
    if (name === owner) added.push(f);
    for (let j = 0; j < 3; j++) {
      const a = q[j], b = q[(j + 1) % 3];
      if (name !== owner) {
        if (!seam.has(a) || !seam.has(b)) continue;
        assert.equal(name, axisOwner);
        assert.equal(retained.get(a), b);
        retained.delete(a);
        continue;
      }
      assert.ok(a >= prior.vertexIds.length || seam.has(a));
      const key = Math.min(a, b) * 65536 + Math.max(a, b);
      const first = edgeUses.get(key);
      if (first) {
        assert.equal(first.uses, 1);
        assert.equal(first.a, b);
        assert.equal(first.b, a);
        first.uses++;
      } else edgeUses.set(key, { a, b, uses: 1 });
    }
  }
  assert.equal(retained.size, 0);
  for (const { a, b, uses } of edgeUses.values()) {
    if (uses === 2) continue;
    const i = rim.indexOf(a);
    assert.ok(i !== -1 && rim[(i + 1) % rim.length] === b);
    seenNewRim.add(a);
  }
  assert.equal(seenNewRim.size, rim.length);
  assert.equal(mesh.vertexIds.length - prior.vertexIds.length + rim.length - edgeUses.size + added.length, 1);
  const origin = source.points[0];
  for (const p of [mesh.referencePosition, mesh.position]) {
    const signed = (q: Uint16Array) => {
      const a = sub(at(p, q[0]), origin), b = sub(at(p, q[1]), origin), c = sub(at(p, q[2]), origin);
      return dot(a, cross(b, c)) / 6;
    };
    let volume = 0, minAltitude = Infinity;
    for (const f of added) {
      const q = tri(mesh.index, f);
      const a = at(p, q[0]), b = at(p, q[1]), c = at(p, q[2]);
      const u = sub(b, a), v = sub(c, b), w = sub(a, c);
      minAltitude = Math.min(minAltitude, Math.hypot(...cross(u, v)) / Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...w)));
      volume += signed(q);
    }
    for (const id of trueRetired) volume -= signed(tri(prior.index, prior.faceIds.indexOf(id)));
    assert.ok(volume > 0.000012 && minAltitude > 0.00015);
    t.diagnostic(`${p.constructor.name} local added volume=${volume}; min altitude=${minAltitude}, authored units`);
  }
});

test("both coordinate streams show a widening shoulder, flattened midblade, and tapered tip in the retained direction", (t) => {
  for (const p of [mesh.referencePosition, mesh.position]) {
    const spans = rings.map((r) => {
      const top = at(p, r[10]), bottom = at(p, r[4]);
      return {
        center: mul(add(top, bottom), 0.5),
        width: Math.hypot(...sub(at(p, r[7]), at(p, r[1]))),
        thickness: Math.hypot(...sub(top, bottom)),
      };
    });
    const max = spans.reduce((a, b) => a.width > b.width ? a : b);
    const end = spans.at(-1)!;
    assert.ok(max.width > 0.048 && max.width < 0.056 && max.thickness > 0.012);
    assert.ok(max.width > 3 * spans[0].width && max.width > 7 * end.width);
    assert.ok(max.thickness / max.width > 0.25 && max.thickness / max.width < 0.27);
    assert.ok(spans.every(({ thickness }) => thickness > 0.0015));
    const actualDirection = unit(sub(at(p, tip), spans[0].center));
    const authoredDirection = unit(sub(source.points[2], source.points[0]));
    assert.ok(dot(actualDirection, authoredDirection) > 0.992);
    assert.ok(Math.hypot(...sub(at(p, tip), source.points[2])) < 4e-8);
    t.diagnostic(`${p.constructor.name} max width=${max.width}; maximum-width section thickness=${max.thickness}; terminal width=${end.width}, authored units`);
  }
});

test("wrong wall ownership, moved pins, flipped cuts and collar seams refuse the graft", () => {
  const first = prior.faceIds.indexOf(trueRetired[0]);
  const faceOwners = prior.faceOwners.slice();
  faceOwners[first] = prior.faceOwners.find((id) => id.startsWith("borage-fork/collar/"))!;
  assert.throws(() => graftBorageFirstCymeBract({ ...prior, faceOwners }), /No safe indexed/);
  const referencePosition = prior.referencePosition.slice(), position = prior.position.slice();
  referencePosition[3 * rim[0]] += 0.0001;
  position[3 * rim[0]] = referencePosition[3 * rim[0]];
  assert.throws(() => graftBorageFirstCymeBract({ ...prior, referencePosition, position }), /No safe indexed/);
  const index = prior.index.slice();
  [index[3 * first], index[3 * first + 1]] = [index[3 * first + 1], index[3 * first]];
  assert.throws(() => graftBorageFirstCymeBract({ ...prior, index }), /No safe indexed/);
  assert.throws(() => graftBorageFirstCymeBract({ ...prior, mouth: [...prior.mouth, rim[0]] }), /No safe indexed/);
});
