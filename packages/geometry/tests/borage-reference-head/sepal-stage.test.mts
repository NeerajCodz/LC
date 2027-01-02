import assert from "node:assert/strict";
import { test } from "node:test";
import { pointAt, verifyBractContacts } from "../../src/borage/first-cyme-bract/contacts.mjs";
import { buildBorageMatureCalyx } from "../../src/borage/mature-calyx/index.mjs";
import {
  assembleBorageReferenceSepalStage,
  prepareBorageReferenceSepalStage,
  transportBorageReferenceSepalBristle,
} from "../../src/borage/reference-head/sepal-stage.mjs";
import { buildBorageReferencePortraitBristles } from "../../src/borage/reference-shoot/portrait-bristles.mjs";
import { buildBorageReferencePortrait } from "../../src/borage/reference-shoot/portrait.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../../src/borage/rooted-fork/path.mjs";

type Position = Float64Array | Float32Array;
type Index = Uint16Array | Uint32Array;
type Pair = { inner: number; outer: number };
type Box = { lo: Vec; hi: Vec };
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const corners = (index: Index, f: number): Vec => [index[3 * f], index[3 * f + 1], index[3 * f + 2]];
const range = (lo: number, hi: number): Box => ({ lo: [lo, lo, lo], hi: [hi, hi, hi] });

function include(box: Box, p: Vec) {
  for (let k = 0; k < 3; k++) {
    box.lo[k] = Math.min(box.lo[k], p[k]);
    box.hi[k] = Math.max(box.hi[k], p[k]);
  }
}

function segmentBox(a: Vec, b: Vec) {
  const box = range(Infinity, -Infinity);
  include(box, a);
  include(box, b);
  return box;
}

const overlaps = (a: Box, b: Box) => a.lo.every((x, k) => x <= b.hi[k] && b.lo[k] <= a.hi[k]);

function* trianglesNear(p: Position, index: Index, start: number, end: number, box: Box) {
  for (let f = start; f < end; f++) {
    const i = 3 * index[3 * f], j = 3 * index[3 * f + 1], l = 3 * index[3 * f + 2];
    if (box.lo.some((lo, k) => Math.max(p[i + k], p[j + k], p[l + k]) < lo ||
      box.hi[k] < Math.min(p[i + k], p[j + k], p[l + k]))) continue;
    const a = pointAt(p, i / 3), b = pointAt(p, j / 3), c = pointAt(p, l / 3);
    const bounds = segmentBox(a, b);
    include(bounds, c);
    yield { f, a, b, c, bounds, n: cross(sub(b, a), sub(c, a)) };
  }
}

type Triangle = ReturnType<typeof trianglesNear> extends Generator<infer T> ? T : never;

// Clip the segment to the plane and the three triangle halfspaces. Test the
// entire path, including coplanar entry; checking just endpoints misses snags.
function contact(triangle: Triangle, from: Vec, to: Vec) {
  const { a, b, c, n } = triangle;
  const d0 = dot(n, sub(from, a)), d1 = dot(n, sub(to, a));
  if ((d0 > 0 && d1 > 0) || (d0 < 0 && d1 < 0)) return Infinity;
  let lo = d0 === d1 ? 0 : d0 / (d0 - d1);
  let hi = d0 === d1 ? 1 : lo;
  for (const [u, v] of [[a, b], [b, c], [c, a]]) {
    const edge = sub(v, u), inward = cross(n, edge);
    const p = dot(inward, sub(from, u)), q = dot(inward, sub(to, u));
    if (p < 0 && q < 0) return Infinity;
    if (p < 0) lo = Math.max(lo, p / (p - q));
    if (q < 0) hi = Math.min(hi, p / (p - q));
  }
  return lo <= hi ? lo : Infinity;
}

function assertFixed(p: Position, open: Position, vertices: Iterable<number>, ids: readonly string[]) {
  for (const v of vertices)
    assert.deepEqual(pointAt(p, v), pointAt(open, v), `fixed vertex ${ids[v]} moved`);
}

function assertSkin(
  p: Position,
  original: Position,
  pairs: readonly Pair[],
  faces: readonly { f: number; vs: Vec; skin: boolean }[],
  faceIds: readonly string[],
) {
  const outward = new Map<number, Vec>();
  for (const { outer, inner } of pairs) {
    const separation = sub(pointAt(p, outer), pointAt(p, inner));
    const thickness = Math.hypot(...separation);
    assert.ok(Number.isFinite(thickness) && thickness > 0,
      `nonpositive paired skin at ${inner}/${outer} in ${p.constructor.name}`);
    const oldOuter = pointAt(original, outer), oldInner = pointAt(original, inner);
    const expected = Math.hypot(...sub(oldOuter, oldInner));
    // The difference of two rounded segments can include one rounding
    // error per endpoint from each stream; this is not a contact tolerance.
    const endpointError = (p instanceof Float32Array ? 2 ** -24 : Number.EPSILON)
      * (Math.hypot(...oldOuter) + Math.hypot(...oldInner)
        + Math.hypot(...pointAt(p, outer)) + Math.hypot(...pointAt(p, inner)));
    assert.ok(Math.abs(thickness - expected) <= endpointError,
      `paired thickness changed at ${inner}/${outer} in ${p.constructor.name}`);
    outward.set(outer, separation);
    outward.set(inner, mul(separation, -1));
  }
  for (const { f, vs: [a, b, c], skin } of faces) {
    const root = pointAt(p, a);
    const n = cross(sub(pointAt(p, b), root), sub(pointAt(p, c), root));
    const area = Math.hypot(...n);
    assert.ok(Number.isFinite(area) && area > 0, `degenerate ${faceIds[f]} in ${p.constructor.name}`);
    if (!skin) continue;
    // The corresponding skin, not a smoothed normal across the sharp cap,
    // establishes each corner's physical exterior direction.
    for (const v of [a, b, c]) {
      const signed = dot(n, outward.get(v)!);
      assert.ok(Number.isFinite(signed) && signed > 0,
        `inverted paired corner ${faceIds[f]} at ${v} in ${p.constructor.name}`);
    }
  }
}

const pathOf = (hairs: ReturnType<typeof buildBorageReferencePortraitBristles>, strand: number) =>
  new Float32Array([...pointAt(hairs.roots, strand), ...pointAt(hairs.bends, strand), ...pointAt(hairs.tips, strand)]);

test("the five mounted mature sepals retain their paired charts, anchors and hair bindings in three combined poses", async (t) => {
  const portrait = buildBorageReferencePortrait();
  const pilot = prepareBorageReferenceSepalStage(portrait);
  const whorl = prepareBorageReferenceSepalStage(portrait, "all");
  const head = portrait.heads.find(({ id }) => id === "apex-front-shoulder");
  assert.ok(head?.stage === "mature");
  const calyx = buildBorageMatureCalyx();
  const mounted = new Map(portrait.vertexIds.map((id, v) => [id, v]));
  function mountedVertex(v: number) {
    const id = `${head!.owner}/${calyx.vertexIds[v]}`;
    const found = mounted.get(id);
    assert.notEqual(found, undefined, id);
    return found!;
  }
  const verticesOf = (rows: readonly (readonly Pair[])[]) =>
    rows.flatMap((row) => row.flatMap(({ inner, outer }) => [inner, outer]));
  const shoulder = [`${head.owner}/borage-original/cluster/1/calyx/v/shoulder/`,
    `${head.owner}/borage-original/cluster/1/calyx/v/inner-shoulder/`];
  const shoulderPins = portrait.vertexIds.flatMap((id, v) => shoulder.some((s) => id.startsWith(s)) ? [v] : []);
  const end = head.faceStart + head.faceCount;
  const sepals = calyx.calyx.sepals.map((donor) => {
    const owner = `${head.owner}/${donor.owner}`;
    const rows = donor.outer.map((row, r) => row.map((o, j) => ({
      inner: mountedVertex(donor.inner[r][j]), outer: mountedVertex(o),
    })));
    const faces: { f: number; vs: Vec; skin: boolean }[] = [];
    for (let f = head.faceStart; f < end; f++) {
      if (portrait.faceOwners[f] !== owner) continue;
      const id = portrait.faceIds[f];
      const skin = id.startsWith(`${owner}/f/outer/`) || id.startsWith(`${owner}/f/inner/`);
      faces.push({ f, vs: corners(portrait.index, f), skin });
    }
    return { owner, rows, faces };
  });
  const pairs = sepals.flatMap(({ rows }) => rows.flat());
  const chart = sepals.flatMap(({ faces }) => faces);
  const anchors = [...head.mount.rim, ...shoulderPins, ...sepals.flatMap(({ rows }) => verticesOf(rows.slice(0, 3)))];
  const moving = new Set(sepals.flatMap(({ rows }) => verticesOf(rows.slice(3))));
  const pilotMoving = new Set(verticesOf(sepals[0].rows.slice(3)));
  assert.equal(whorl.head, head);
  assert.equal(pilot.head, head);
  const describe = ({ owner, rows, faces }: typeof pilot) => ({ owner, rows, faces });
  const expected = sepals.map(({ owner, rows, faces }) => ({ owner, rows, faces: faces.map(({ f }) => f) }));
  assert.equal(expected.length, 5);
  assert.deepEqual(describe(pilot), expected[0]);
  assert.deepEqual(whorl.sepals.map(describe), expected);
  assert.deepEqual(whorl.faces, chart.map(({ f }) => f));
  assert.equal(new Set(head.mount.rim).size, 24, "original welded inlet pins");
  assert.ok(shoulderPins.length > 0 && anchors.every((v) => !moving.has(v)),
    "the original calyx shoulder and basal strips are outside the controls");

  const { index, faceIds, vertexIds } = portrait;
  const open = {
    index: index.slice(), faceIds: faceIds.slice(), faceOwners: portrait.faceOwners.slice(),
    vertexIds: vertexIds.slice(), vertexOwners: portrait.vertexOwners.slice(), faceRoles: portrait.faceRoles.slice(),
    referencePosition: portrait.referencePosition.slice(), position: portrait.position.slice(),
  };
  const hairs = buildBorageReferencePortraitBristles(portrait);
  const originalFaces = hairs.faceIndices.slice(), originalWeights = hairs.barycentric.slice();
  const posedOwners = new Set(sepals.map(({ owner }) => owner));
  const strands = Array.from(originalFaces.keys()).filter((i) => posedOwners.has(portrait.faceOwners[originalFaces[i]]));
  for (const strand of strands) {
    const f = originalFaces[strand];
    assert.ok(faceIds[f].startsWith(`${portrait.faceOwners[f]}/f/outer/`), `strand ${strand} is not on the exterior`);
  }
  const fixedStrand = originalFaces.findIndex((f) => f >= head.faceStart && f < end && !posedOwners.has(portrait.faceOwners[f]));
  assert.notEqual(fixedStrand, -1, "a real baked strand on the fixed head");
  const originalPaths = strands.map((i) => pathOf(hairs, i));
  const fixedPath = pathOf(hairs, fixedStrand);
  const midpoint = (p: Position, { outer, inner }: Pair) => mul(add(pointAt(p, outer), pointAt(p, inner)), 0.5);
  const middle = (row: readonly Pair[]) => row[row.length >> 1];
  const { center, axis, u, v, radius } = head.mount;
  const profiles = sepals.map(({ owner, rows }) => {
    const tip = middle(rows.at(-1)!), belowTip = middle(rows.at(-2)!);
    const rootFromCenter = sub(midpoint(open.referencePosition, middle(rows[0])), center);
    const radial = unit(sub(rootFromCenter, mul(axis, dot(rootFromCenter, axis))));
    return {
      owner,
      spread: (p: Position) => dot(sub(midpoint(p, tip), center), radial),
      heading: (p: Position) => dot(unit(sub(midpoint(p, tip), midpoint(p, belowTip))), radial),
    };
  });
  const throat = add(center, add(mul(u, 0.013 * radius), mul(v, 0.021 * radius)));
  const above = add(throat, mul(axis, 12 * radius));
  const previous = [open.referencePosition, open.position];
  for (const name of ["open", "intermediate", "folded"] as const) {
    await t.test(name, () => {
      const sparse = whorl.pose(name);
      const single = pilot.pose(name);
      assert.equal(sparse.referencePosition.length, 3 * sparse.vertices.length);
      const { referencePosition, position } = assembleBorageReferenceSepalStage(portrait, sparse);
      if (name === "open") {
        assert.equal(sparse.vertices.length, 0);
        assert.equal(referencePosition, portrait.referencePosition);
        assert.equal(position, portrait.position);
        assert.deepEqual(single, sparse);
      } else {
        assert.equal(sparse.vertices.length, moving.size);
        assert.deepEqual(new Set(sparse.vertices), moving, "five distal paired charts, with no repeated controls");
        assert.equal(single.vertices.length, pilotMoving.size);
        assert.deepEqual(new Set(single.vertices), pilotMoving, "the default still controls only sepal zero");
        assert.deepEqual(single.vertices, sparse.vertices.subarray(0, single.vertices.length));
        assert.deepEqual(single.referencePosition, sparse.referencePosition.subarray(0, single.referencePosition.length));
      }
      for (const [j, p] of [referencePosition, position].entries()) {
        const original = j === 0 ? open.referencePosition : open.position;
        if (name !== "open") {
          for (const { owner, spread, heading } of profiles) {
            assert.ok(spread(p) < spread(previous[j]) && heading(p) < heading(previous[j]),
              `${owner} does not draw inward and turn farther toward the axis in ${p.constructor.name}`);
          }
        }
        previous[j] = p;
        assertFixed(p, original, anchors, vertexIds);
        for (let i = 0; i < p.length; i++) {
          if (!moving.has(Math.floor(i / 3)) && !Object.is(p[i], original[i]))
            assert.fail(`unrelated coordinate changed at ${vertexIds[Math.floor(i / 3)]}`);
        }
        assertSkin(p, original, pairs, chart, faceIds);
        let nearest = Infinity, hit = -1;
        for (const tri of trianglesNear(p, index, head.faceStart, end, segmentBox(above, throat))) {
          const t = contact(tri, above, throat);
          if (t < nearest) { nearest = t; hit = tri.f; }
        }
        assert.ok(portrait.faceOwners[hit]?.endsWith("/gynoecium/stigma"),
          `mature aperture ray hits ${faceIds[hit]} before the stigma in ${p.constructor.name}`);
      }
      // One combined patch must clear both its other sepals and every
      // inherited face in the portrait, in the exact and emitted streams.
      verifyBractContacts(referencePosition, position, index, faceIds, whorl.faces);

      // Stable face ordinals and barycentrics must reconstruct each transported
      // strand's root; the rest of its centreline must remain outside the skin.
      const fringeBounds = range(Infinity, -Infinity);
      const boundOwners = new Set<string>();
      const movingFringe = new Set<string>();
      const paths = strands.map((strand, i) => {
        const f = originalFaces[strand];
        const path = transportBorageReferenceSepalBristle(portrait, position, hairs, strand);
        assert.ok(path.length === 9 && path.every(Number.isFinite), `invalid strand path ${strand}`);
        if (name === "open") assert.deepEqual(path, originalPaths[i]);
        const [a, b, c] = corners(index, f).map((v) => pointAt(position, v));
        const [wa, wb, wc] = pointAt(originalWeights, strand);
        assert.ok(wa > 0 && wb > 0 && wc > 0 && wa + wb + wc === 1);
        const points = [pointAt(path, 0), pointAt(path, 1), pointAt(path, 2)] as const;
        const [root, bend, tip] = points;
        const owner = portrait.faceOwners[f];
        boundOwners.add(owner);
        if (root.some((x, k) => x !== originalPaths[i][k])) movingFringe.add(owner);
        for (let k = 0; k < 3; k++)
          assert.equal(root[k], Math.fround(wa * a[k] + wb * b[k] + wc * c[k]), `${faceIds[f]} lost root ${strand}`);
        const n = cross(sub(b, a), sub(c, a));
        assert.ok(dot(sub(bend, root), n) > 0 && dot(sub(tip, bend), n) > 0,
          `${faceIds[f]} strand ${strand} points into its skin`);
        for (const p of points) include(fringeBounds, p);
        return { f, strand, points };
      });
      assert.deepEqual(boundOwners, posedOwners, "real baked strands on every mounted sepal");
      if (name !== "open") assert.deepEqual(movingFringe, posedOwners, "fringe follows every changed sepal");
      assert.deepEqual(transportBorageReferenceSepalBristle(portrait, position, hairs, fixedStrand), fixedPath);
      const closeFaces = [...trianglesNear(position, index, 0, faceIds.length, fringeBounds)];
      for (const { f, strand, points } of paths) {
        for (let j = 0; j < 2; j++) {
          const a = points[j], b = points[j + 1], box = segmentBox(a, b);
          for (const tri of closeFaces) {
            // The emitted root is rounded on its source face. The outward
            // segment check above handles this one intended contact.
            if ((j === 0 && tri.f === f) || !overlaps(box, tri.bounds)) continue;
            assert.equal(contact(tri, a, b), Infinity, `strand ${strand} meets ${faceIds[tri.f]}`);
          }
        }
      }
      for (const [i, strand] of strands.entries()) assert.deepEqual(pathOf(hairs, strand), originalPaths[i]);
      assert.deepEqual(hairs.faceIndices, originalFaces);
      assert.deepEqual(hairs.barycentric, originalWeights);
      for (const key of Object.keys(open) as (keyof typeof open)[]) assert.deepEqual(portrait[key], open[key], key);
    });
  }

  await t.test("a collapsed paired skin or one displaced weld pin fails its local gate", () => {
    const collapsed = open.referencePosition.slice();
    const { inner, outer } = sepals[0].rows[8][2];
    collapsed.set(pointAt(collapsed, outer), 3 * inner);
    assert.throws(() => assertSkin(collapsed, open.referencePosition, pairs, chart, faceIds), /nonpositive paired skin/);
    const movedPin = open.referencePosition.slice();
    movedPin[3 * anchors[0]] += 0.000001;
    assert.throws(() => assertFixed(movedPin, open.referencePosition, anchors, vertexIds), /fixed vertex .* moved/);
  });

  await t.test("coincident faces on different sepals are not treated as a welded seam", () => {
    const { referencePosition, position } = assembleBorageReferenceSepalStage(portrait, whorl.pose("folded"));
    const source = sepals[0].faces.find(({ vs, skin }) => skin && vs.every((v) => moving.has(v)))!;
    const target = sepals[1].faces.find(({ skin }) => skin)!;
    for (const p of [referencePosition, position]) {
      for (const [i, v] of source.vs.entries()) p.set(pointAt(p, target.vs[i]), 3 * v);
    }
    assert.throws(() => verifyBractContacts(referencePosition, position, index, faceIds, [source.f, target.f]),
      /Forbidden Borage bract contact \(Float64Array\): .*\/sepal\/0\/.* \/ .*\/sepal\/1\//);
  });
});
