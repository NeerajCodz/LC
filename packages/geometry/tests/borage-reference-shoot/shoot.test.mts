import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageReferenceShoot } from "../../src/borage/reference-shoot/index.mjs";
import { assertOutward, indexedCarrier } from "./indexed-carrier.mjs";

type Position = Float32Array | Float64Array;
type Ring = readonly number[];
type Vec = [number, number, number];
const shoot = buildBorageReferenceShoot();

const at = (p: Position, i: number): Vec => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
function center(p: Position, ring: Ring): Vec {
  const sum: Vec = [0, 0, 0];
  for (const i of ring) {
    assert.ok(Number.isInteger(i) && i >= 0 && 3 * i + 2 < p.length, `ring sample ${i}`);
    for (let k = 0; k < 3; k++) sum[k] += p[3 * i + k];
  }
  return [sum[0] / ring.length, sum[1] / ring.length, sum[2] / ring.length];
}
function within(value: number, min: number, max: number, label: string) {
  assert.ok(value >= min && value <= max, `${label}: ${value}, wanted ${min}–${max} H`);
}
function width(p: Position, ring: Ring, min: number, max: number, label: string) {
  const half = ring.length / 2;
  assert.ok(Number.isInteger(half) && half >= 2, "complete diametral section");
  for (let k = 0; k < half; k++) {
    const [x, y, z] = at(p, ring[k]);
    const [u, v, w] = at(p, ring[k + half]);
    within(Math.hypot(x - u, y - v, z - w), min, max, label);
  }
}

test("the capped carrier has one outward genus-zero indexed surface", () => {
  const { index, referencePosition, position } = shoot;
  const vertices = referencePosition.length / 3;
  const topology = indexedCarrier(index, vertices);
  topology.assertConnected();
  assert.equal(vertices - topology.edges.size + index.length / 3, 2, "closed carrier Euler characteristic");
  assert.equal(position.length, referencePosition.length);
  for (let i = 0; i < position.length; i++) {
    assert.equal(position[i], Math.fround(referencePosition[i]), `render coordinate ${i}`);
  }
  for (const p of [referencePosition, position]) assertOutward(index, p);
});

test("the terminal continuation and five distinct lateral welds survive opening the seven proof ports", () => {
  const { index, referencePosition, faceOwners, faceIds, trunk, cymes, attachments, ports } = shoot;
  const vertices = referencePosition.length / 3;
  const topology = indexedCarrier(index, vertices);
  const tiers = ["terminal", "upper-left", "middle-right", "lower-left", "upper-right", "crown-left"];
  assert.deepEqual(cymes.map(({ id }) => id), tiers);
  assert.deepEqual(attachments.map(({ id }) => id), tiers);
  assert.deepEqual(ports.map(({ id }) => id), ["crop", ...tiers], "the caps are bare axis cuts, not flower attachments");
  assert.equal(faceOwners.length, index.length / 3);
  assert.equal(faceIds.length, faceOwners.length);

  function ringKeys(ring: Ring) {
    assert.ok(ring.length >= 3 && new Set(ring).size === ring.length, "simple rim");
    return ring.map((a, k) => {
      assert.ok(Number.isInteger(a) && a >= 0 && a < vertices, `rim sample ${a}`);
      return topology.key(a, ring[(k + 1) % ring.length]);
    });
  }
  function sameRing(a: Ring, b: Ring) {
    assert.deepEqual(new Set(ringKeys(a)), new Set(ringKeys(b)));
  }
  function axisRing(ring: Ring, owner: string) {
    for (const key of ringKeys(ring)) {
      const edge = topology.edges.get(key);
      assert.ok(edge, `missing section edge on ${owner}`);
      assert.ok(
        faceOwners[topology.faceAt(edge.forward!)] === owner ||
          faceOwners[topology.faceAt(edge.reverse!)] === owner,
        `section edge not used by ${owner}`,
      );
    }
  }

  const seamEdges = new Map<number, readonly [string, string]>();
  const seamVertices = new Set<number>();
  function seam(ring: Ring, a: string, b: string) {
    for (const v of ring) {
      assert.ok(!seamVertices.has(v), `separate carrier seams touch at vertex ${v}`);
      seamVertices.add(v);
    }
    let leadingOwner: string | undefined;
    for (const [k, key] of ringKeys(ring).entries()) {
      const edge = topology.edges.get(key);
      assert.ok(edge, `missing original seam edge ${key}`);
      const oriented = ring[k] < ring[(k + 1) % ring.length] ? edge.forward! : edge.reverse!;
      const owner = faceOwners[topology.faceAt(oriented)];
      assert.ok(owner === a || owner === b, `wrong sheet facing around seam edge ${key}`);
      leadingOwner ??= owner;
      assert.equal(owner, leadingOwner, `seam exchanges sides at edge ${key}`);
      seamEdges.set(key, [a, b]);
    }
  }

  const wallOwners = new Set([trunk.owner, ...cymes.map(({ owner }) => owner)]);
  assert.equal(wallOwners.size, 7);
  for (const [i, cyme] of cymes.entries()) {
    const { parentOwner, childOwner, mouth, throat, collarOwner } = attachments[i];
    assert.equal(parentOwner, trunk.owner);
    assert.equal(childOwner, cyme.owner);
    sameRing(throat, cyme.sections[0]);
    axisRing(cyme.landmark, cyme.owner);
    if (i === 0) {
      assert.equal(collarOwner, undefined);
      sameRing(mouth, throat);
      sameRing(mouth, trunk.sections.at(-1)!);
      seam(mouth, parentOwner, childOwner);
    } else {
      assert.ok(collarOwner && !wallOwners.has(collarOwner), "independent lateral collar");
      wallOwners.add(collarOwner);
      seam(mouth, parentOwner, collarOwner);
      seam(throat, collarOwner, childOwner);
    }
  }
  // Only the trunk, six axes and five collars own wall geometry here.
  // Neither the caps nor the axis landmarks are flower or stage evidence.
  assert.deepEqual(new Set(faceOwners), wallOwners);

  const capFaces = new Set<number>();
  for (const [f, id] of faceIds.entries()) if (id.includes("/f/cap/")) capFaces.add(f);
  const portRims = new Map<number, (typeof ports)[number]>();
  const portCenters = new Set<number>();
  const portOwners = new Set(ports.map(({ owner }) => owner));
  assert.deepEqual(portOwners, new Set([trunk.owner, ...cymes.map(({ owner }) => owner)]));
  for (const port of ports) {
    const axis = cymes.find(({ owner }) => owner === port.owner);
    sameRing(port.rim, axis ? axis.sections.at(-1)! : trunk.sections[0]);
    assert.ok(!portCenters.has(port.center) && !port.rim.includes(port.center));
    portCenters.add(port.center);
    for (const key of ringKeys(port.rim)) {
      assert.ok(!portRims.has(key) && !seamEdges.has(key), "proof rim is not an attachment seam");
      portRims.set(key, port);
    }
  }

  const remainingCaps = new Set(capFaces);
  for (const [key, edge] of topology.edges) {
    const a = topology.faceAt(edge.forward!), b = topology.faceAt(edge.reverse!);
    const aCap = capFaces.has(a), bCap = capFaces.has(b);
    if (aCap !== bCap) {
      const port = portRims.get(key);
      assert.ok(port, `unadvertised proof boundary ${key}`);
      const cap = aCap ? a : b;
      assert.ok(remainingCaps.delete(cap), "exactly one rim edge per cap triangle");
      assert.equal(faceOwners[a], port.owner);
      assert.equal(faceOwners[b], port.owner);
      assert.ok(index.subarray(3 * cap, 3 * cap + 3).includes(port.center), "proof triangle belongs to its fan");
      portRims.delete(key);
    } else if (faceOwners[a] !== faceOwners[b]) {
      const owners = seamEdges.get(key);
      assert.ok(!aCap && owners, `unadvertised cross-owner edge ${key}`);
      assert.ok(owners.includes(faceOwners[a]) && owners.includes(faceOwners[b]), `wrong sheets at seam edge ${key}`);
      seamEdges.delete(key);
    }
  }
  assert.equal(seamEdges.size, 0, "every advertised attachment uses the original indices on both sheets");
  assert.equal(portRims.size, 0, "only whole proof rims open");
  assert.equal(remainingCaps.size, 0, "all proof faces are removable fan triangles");
  topology.assertConnected(capFaces);
});

test("slender carrier sections retain the spray tiers and root both crown arches in authored crop H", () => {
  const { trunk, cymes, attachments, ports } = shoot;
  for (const p of [shoot.referencePosition, shoot.position]) {
    // H is the authored crop height (one coordinate unit), not the extent
    // of these bare axes. Missing corollas and buds cannot define its scale.
    const crop = center(p, trunk.sections[0]);
    within(crop[1], -0.001, 0.001, "crop origin");
    width(p, trunk.sections[0], 0.015, 0.023, "crop trunk core");
    width(p, trunk.sections.at(-1)!, 0.010, 0.015, "tapered trunk core at terminal cyme");
    for (const port of ports) {
      const [x, y, z] = center(p, port.rim);
      const [u, v, w] = at(p, port.center);
      within(Math.hypot(x - u, y - v, z - w), 0, 1e-6, "proof fan center stays at its cut");
    }

    const y = (q: Vec) => q[1] - crop[1];
    const referenceTier = [0.93, 0.63, 0.45, 0.24, 0.844, 0.818];
    const authoredSeat = [0.61, 0.40, 0.19, 0.716, 0.780];
    const referenceSide = [-1, 1, -1, 1, -1];
    const seats = attachments.map(({ mouth }) => center(p, mouth));
    for (const [i, cyme] of cymes.entries()) {
      const root = cyme.sections[0], tip = cyme.sections.at(-1)!;
      const landmark = center(p, cyme.landmark);
      const tier = referenceTier[i];
      within(y(landmark), tier - 0.035, tier + 0.035, `axis tier ${i}`);
      width(p, root, 0.009, 0.015, `axis ${i} root core`);
      width(p, tip, 0.003, 0.007, `axis ${i} tip core`);
      if (i === 0) {
        assert.ok(y(seats[i]) > y(seats[1]) && y(landmark) > y(seats[i]), "terminal cyme rises above the upper lateral seat");
      } else {
        const seat = authoredSeat[i - 1];
        within(y(seats[i]), seat - 0.035, seat + 0.035, `lateral seat ${i}`);
        assert.ok((landmark[0] - seats[i][0]) * referenceSide[i - 1] > 0.06, `axis ${i} extends to its own side of the shoot`);
        if (cyme.id === "upper-right") {
          const end = center(p, tip);
          within(y(seats[i]), 0.708, 0.725, "companion trunk insertion");
          within(y(landmark), 0.826, 0.860, "companion arch");
          assert.ok(landmark[2] < crop[2] - 0.05, "companion recedes behind the front projection");
          assert.ok(end[0] > landmark[0] && y(end) < y(landmark) - 0.02, "companion axis returns below its crest");
        } else if (cyme.id === "crown-left") {
          const end = center(p, tip);
          within(y(seats[i]), 0.771, 0.789, "left crown trunk insertion");
          within(y(landmark), 0.795, 0.830, "left crown crest");
          assert.ok(landmark[2] > crop[2] + 0.02, "left crown extends forward of the trunk");
          assert.ok(y(end) < y(landmark) - 0.06, "left crown bends back down into the gap");
        }
      }
    }
  }
});
