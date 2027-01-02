import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageReferenceShoot } from "../../src/borage/reference-shoot/index.mjs";
import { referencePedicels } from "../../src/borage/reference-shoot/inflorescences.mjs";
import { buildBorageReferencePedicels } from "../../src/borage/reference-shoot/pedicels.mjs";
import { buildBorageReferencePortraitBristles } from "../../src/borage/reference-shoot/portrait-bristles.mjs";
import { buildBorageReferencePortrait } from "../../src/borage/reference-shoot/portrait.mjs";
import { cross, sub, type Vec } from "../../src/borage/rooted-fork/path.mjs";

const portrait = buildBorageReferencePortrait();
const { carrier, index, faceIds, faceOwners, faceRoles, vertexIds, vertexOwners, position, referencePosition } = portrait;
const prefix = "borage-reference-shoot/";
const sites = [
  { id: "lower-cauline", role: "cauline-leaf", parent: "trunk", row: 58, sector: 22, length: [0.150, 0.194], xSign: 1 },
  { id: "upper-cauline", role: "cauline-leaf", parent: "trunk", row: 110, sector: 13, length: [0.107, 0.147], xSign: -1 },
  { id: "larger-terminal", role: "terminal-bract", parent: "cyme/terminal", row: 8, sector: 13, length: [0.032, 0.049], xSign: -1 },
  { id: "smaller-terminal", role: "terminal-bract", parent: "cyme/terminal", row: 40, sector: 20, length: [0.020, 0.037], xSign: 1 },
] as const;

type Indices = Uint16Array | Uint32Array;
type Points = Float32Array | Float64Array;
type HalfEdge = { a: number; b: number; face: number };
const at = (p: Points, v: number): Vec => [p[3 * v], p[3 * v + 1], p[3 * v + 2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const edge = (a: number, b: number) => Math.min(a, b) * vertexIds.length + Math.max(a, b);
const next = (c: number) => c + (c % 3 === 2 ? -2 : 1);
const ownerOf = (id: string) => `${prefix}foliage/${id}`;
const normal = (p: Points, f: number) => {
  const a = at(p, index[3 * f]);
  return cross(sub(at(p, index[3 * f + 1]), a), sub(at(p, index[3 * f + 2]), a));
};

function incidences(indices: Indices, faces: readonly number[]) {
  const edges = new Map<number, HalfEdge[]>();
  for (const face of faces) for (let c = 3 * face; c < 3 * face + 3; c++) {
    const a = indices[c], b = indices[next(c)], key = edge(a, b);
    const half = { a, b, face };
    const pair = edges.get(key);
    if (pair) pair.push(half);
    else edges.set(key, [half]);
  }
  return edges;
}

function center(p: Points, ring: readonly number[]): Vec {
  let x = 0, y = 0, z = 0;
  for (const v of ring) {
    x += p[3 * v]; y += p[3 * v + 1]; z += p[3 * v + 2];
  }
  return [x / ring.length, y / ring.length, z / ring.length];
}

test("exactly four finite foliage disks replace only their authored parent wall triangles", () => {
  const baseline = buildBorageReferencePedicels(buildBorageReferenceShoot(), referencePedicels);
  const slotById = new Map(baseline.faceIds.map((id, f) => [id, f]));
  assert.deepEqual(carrier.foliage.map(({ id }) => id), sites.map(({ id }) => id));
  const replaced = new Set<number>(), graftFaces = new Set<number>();
  const seams = new Map<number, { half: HalfEdge; parentOwner: string; owner: string; hits: number }>();
  const rimVertices = new Set<number>();

  for (const [i, site] of sites.entries()) {
    const graft = carrier.foliage[i];
    const { id, role, parent, row, sector, length, xSign } = site;
    const owner = ownerOf(id), parentOwner = prefix + parent;
    assert.deepEqual([graft.owner, graft.role, graft.parentOwner, graft.rows, graft.sector],
      [owner, role, parentOwner, [row, row + 1], sector]);
    const retiredIds = [row, row + 1].flatMap((r) => ["a", "b"].map((side) => `${parentOwner}/f/wall/${r}/${sector}/${side}`));
    const retiredSlots = retiredIds.map((faceId) => {
      const f = slotById.get(faceId);
      assert.ok(f !== undefined && !replaced.has(f), faceId);
      assert.equal(baseline.faceOwners[f], parentOwner);
      replaced.add(f);
      return f;
    });
    assert.deepEqual(new Set(graft.retiredFaceIds), new Set(retiredIds));
    assert.deepEqual(new Set(graft.replacedSlots), new Set(retiredSlots));
    assert.equal(graft.retiredFaceIds.length, 4);
    assert.equal(graft.replacedSlots.length, 4);

    const cut = incidences(baseline.index, retiredSlots);
    const boundary = new Map([...cut].filter(([, pair]) => pair.length === 1));
    assert.equal(boundary.size, 6);
    assert.equal(graft.rim.length, 6);
    assert.equal(new Set(graft.rim).size, 6);
    for (const [k, a] of graft.rim.entries()) {
      const b: number = graft.rim[(k + 1) % graft.rim.length];
      assert.equal(vertexOwners[a], parentOwner);
      assert.ok(boundary.has(edge(a, b)), `${id} reuses the exact cut edges`);
      rimVertices.add(a);
    }

    const vertices = new Set<number>();
    const sections = new Set(graft.sections.flat());
    for (const f of graft.faces) {
      assert.ok(f < carrier.faceCount && !graftFaces.has(f), `${id} owns distinct carrier faces`);
      assert.equal(faceOwners[f], owner);
      assert.equal(faceRoles[f], role);
      assert.ok(faceIds[f].startsWith(`${owner}/f/`));
      assert.ok(dot(normal(position, f), normal(referencePosition, f)) > 0, `${faceIds[f]} retains its finite winding in Float32`);
      graftFaces.add(f);
      for (let c = 3 * f; c < 3 * f + 3; c++) vertices.add(index[c]);
    }
    assert.deepEqual(vertices, new Set([...graft.rim, ...sections, graft.tip]));
    assert.equal(vertexOwners[graft.tip], owner);
    for (const v of sections) assert.equal(vertexOwners[v], owner);

    const graftEdges = incidences(index, graft.faces);
    const adjacency = new Map(graft.faces.map((f) => [f, new Array<number>()]));
    assert.equal(vertices.size - graftEdges.size + graft.faces.length, 1, `${id} is a disk`);
    for (const [key, halves] of graftEdges) {
      const retained = boundary.get(key);
      if (retained) {
        assert.equal(halves.length, 1, "a seam is not an internal or duplicate shell edge");
        const [half] = halves;
        assert.deepEqual([half.a, half.b], [retained[0].a, retained[0].b], "fills the original oriented hole");
        assert.ok(!seams.has(key));
        seams.set(key, { half, parentOwner, owner, hits: 0 });
      } else {
        assert.equal(halves.length, 2, "no open blade edge or layered shell");
        const [left, right] = halves;
        assert.ok(left.a === right.b && left.b === right.a, "internal mates have opposite winding");
        adjacency.get(left.face)!.push(right.face);
        adjacency.get(right.face)!.push(left.face);
      }
    }
    assert.equal(seams.size, 6 * (i + 1));
    const queue = [graft.faces[0]], connected = new Set(queue);
    for (const f of queue) for (const mate of adjacency.get(f)!) if (!connected.has(mate)) {
      connected.add(mate);
      queue.push(mate);
    }
    assert.equal(connected.size, graft.faces.length, "no isolated blade, hidden cap, or detached petiole");

    for (const p of [referencePosition, position]) {
      const departure = sub(at(p, graft.tip), center(p, [graft.rim[2], graft.rim[5]]));
      const span = Math.hypot(...departure);
      assert.ok(length[0] < span && span < length[1], `${id} root-to-tip ${span} H`);
      assert.ok(xSign * departure[0] > 0.5 * span, `${id} has its own direction`);
      let width = 0, thickness = 0;
      for (const section of graft.sections) {
        assert.equal(section.length, 12);
        const w = Math.hypot(...sub(at(p, section[1]), at(p, section[7])));
        if (w > width) {
          width = w;
          thickness = Math.hypot(...sub(at(p, section[4]), at(p, section[10])));
        }
      }
      assert.ok(thickness > 0.025 * width && thickness < 0.15 * width, `${id} has finite, thin lamina`);
      const aspect = width / span;
      assert.ok(role === "cauline-leaf" ? aspect > 0.22 && aspect < 0.76 : aspect > 0.08 && aspect < 0.42,
        `${id} is a ${role}, span ${span} H and width ${width} H`);
    }
  }
  assert.equal(replaced.size, 16);
  for (let f = 0; f < carrier.faceCount; f++) {
    if (f >= baseline.faceIds.length || replaced.has(f)) {
      assert.ok(graftFaces.has(f), `no extra carrier additions at slot ${f}`);
      continue;
    }
    assert.equal(faceIds[f], baseline.faceIds[f]);
    assert.equal(faceOwners[f], baseline.faceOwners[f]);
    for (let c = 3 * f; c < 3 * f + 3; c++) {
      const a = index[c], b = index[next(c)];
      assert.equal(a, baseline.index[c], `${faceIds[f]} changes its retained wall triangle`);
      if (!rimVertices.has(a) || !rimVertices.has(b)) continue;
      const seam = seams.get(edge(a, b));
      if (!seam) continue;
      assert.equal(faceOwners[f], seam.parentOwner);
      assert.deepEqual([a, b], [seam.half.b, seam.half.a], `${seam.owner} welds to the retained wall`);
      seam.hits++;
    }
  }
  for (const seam of seams.values()) assert.equal(seam.hits, 1, `${seam.owner}: one retained mate per seam edge`);
  for (let v = 0; v < baseline.vertexIds.length; v++) {
    assert.equal(vertexIds[v], baseline.vertexIds[v]);
    assert.equal(vertexOwners[v], baseline.vertexOwners[v]);
    for (let c = 3 * v; c < 3 * v + 3; c++) {
      assert.equal(referencePosition[c], baseline.referencePosition[c]);
      assert.equal(position[c], baseline.position[c]);
    }
  }
});

test("both foliage surfaces grow fine bristles from real tagged blade triangles", () => {
  const hairs = buildBorageReferencePortraitBristles(portrait);
  const byOwner = new Map(carrier.foliage.map(({ owner, role, faces }) => {
    const side = (f: number) => {
      const chart = faceIds[f].slice(owner.length + 3).split("/");
      if (chart[0] !== "blade") return -1;
      const sector = Number(chart[2]);
      return sector === 0 || sector >= 7 ? 0 : 1;
    };
    const area = [0, 0];
    for (const f of faces) {
      const s = side(f);
      if (s >= 0) area[s] += 0.5 * Math.hypot(...normal(position, f));
    }
    return [owner, { region: role === "cauline-leaf" ? "leaf" : "bract", side, area, counts: [0, 0], radii: 0 }];
  }));
  let trunkCount = 0, trunkRadii = 0;
  for (const [i, face] of hairs.faceIndices.entries()) {
    const owner = faceOwners[face], region = hairs.regions[i];
    const style = byOwner.get(owner);
    if (!style) {
      assert.ok(region !== "leaf" && region !== "bract", `${region} roots must be on its own foliage`);
      if (owner === `${prefix}trunk`) {
        trunkCount++;
        trunkRadii += hairs.radii[i];
      }
      continue;
    }
    const s = style.side(face);
    assert.ok(s >= 0, `${faceIds[face]} cannot seed seam or tip hair`);
    assert.equal(region, style.region);
    const weights = at(hairs.barycentric, i);
    const root = at(hairs.roots, i), bend = at(hairs.bends, i), tip = at(hairs.tips, i);
    assert.ok(weights.every((w) => w > 0));
    assert.equal(weights[0] + weights[1] + weights[2], 1);
    const a = 3 * index[3 * face], b = 3 * index[3 * face + 1], c = 3 * index[3 * face + 2];
    for (let k = 0; k < 3; k++)
      assert.equal(root[k], Math.fround(weights[0] * position[a + k] + weights[1] * position[b + k] + weights[2] * position[c + k]));
    const entry = sub(bend, root), exit = sub(tip, bend), n = normal(position, face);
    assert.ok(dot(entry, n) > 0 && dot(exit, n) > 0, `${faceIds[face]} emerges to its own exterior`);
    const length = Math.hypot(...entry) + Math.hypot(...exit);
    assert.ok(hairs.radii[i] > 0 && hairs.radii[i] < 0.025 * length, "fine strand, not a spike");
    style.counts[s]++;
    style.radii += hairs.radii[i];
  }
  assert.ok(trunkCount > 0);
  for (const [owner, { area, counts, radii, region }] of byOwner) {
    for (let s = 0; s < 2; s++) {
      const density = counts[s] / area[s];
      assert.ok(density > (region === "leaf" ? 35000 : 50000), `${owner} side ${s} is densely seeded (${density})`);
    }
    assert.ok(radii / (counts[0] + counts[1]) < trunkRadii / trunkCount, `${owner} hairs are finer than trunk hairs`);
  }
});

test("foliage stays inside the pinned crop and does not replace its spread-setting heads", () => {
  const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
  const counts = new Map<string, [number, number]>();
  for (const { cymeId, stage } of portrait.heads) {
    const pair: [number, number] = counts.get(cymeId) ?? [0, 0];
    pair[stage === "mature" ? 0 : 1]++;
    counts.set(cymeId, pair);
  }
  assert.deepEqual([...counts], [
    ["terminal", [3, 4]], ["upper-left", [3, 4]], ["middle-right", [3, 4]],
    ["lower-left", [2, 4]], ["upper-right", [2, 4]], ["crown-left", [3, 0]],
  ]);
  for (const p of [referencePosition, position]) {
    const crop = center(p, carrier.trunk.sections[0]);
    for (const [k, expected] of [-0.004, 0, -0.012].entries()) near(crop[k], expected);
    let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
    let quarterLeft = Infinity, quarterRight = -Infinity, lv = -1, rv = -1;
    for (let v = 0; v < vertexIds.length; v++) {
      const x = p[3 * v], y = p[3 * v + 1], z = p[3 * v + 2];
      if (x < left) { left = x; lv = v; }
      if (x > right) { right = x; rv = v; }
      low = Math.min(low, y);
      high = Math.max(high, y);
      const quarter = (x - z) * Math.SQRT1_2;
      quarterLeft = Math.min(quarterLeft, quarter);
      quarterRight = Math.max(quarterRight, quarter);
    }
    for (const [actual, expected] of [
      [left, -0.339182377], [right, 0.360093892], [low, -0.000766728], [high, 1.008311629],
      [quarterLeft, -0.300327400], [quarterRight, 0.233391483],
    ]) near(actual, expected);
    assert.ok(vertexOwners[lv].startsWith(`${prefix}pedicel/lower-left-low-tip/head/`));
    assert.ok(vertexOwners[rv].startsWith(`${prefix}pedicel/middle-right-outer/head/`));
  }
});
