import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyBractContacts } from "../../src/borage/first-cyme-bract/contacts.mjs";
import { buildBorageOriginalCymeBracts } from "../../src/borage/first-cyme-bract/index.mjs";
import { extractBorageReferenceMatureHead } from "../../src/borage/reference-head/mature.mjs";
import { buildBorageReferenceYoungHead } from "../../src/borage/reference-head/young.mjs";
import { buildBorageReferencePortrait } from "../../src/borage/reference-shoot/portrait.mjs";
import { add, cross, mul, sub, type Vec } from "../../src/borage/rooted-fork/path.mjs";

const portrait = buildBorageReferencePortrait({ precision: "float64" });
const { referencePosition, position, index, faceIds, faceOwners, faceRoles, vertexIds, vertexOwners, heads, carrier } = portrait;
const sides = 24;
const companion = "upper-right", crown = "crown-left";
type PointStream = Float64Array | Float32Array;
type Head = typeof heads[number];
const longerBudOrigins = new Map<string, Vec>([
  ["middle-right-under-arc", [0.222, 0.433, 0.050]],
  ["lower-left-rear-drop", [-0.146, 0.218, 0.015]],
]);
const at = (p: PointStream, v: number): Vec => [p[3 * v], p[3 * v + 1], p[3 * v + 2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mounted = ({ mount, vertexStart }: Head, v: number) => v < sides ? mount.rim[v] : vertexStart + v - sides;

function local(p: PointStream, v: number, { center, u, axis, v: radial }: Head["mount"]): Vec {
  const q = sub(at(p, v), center);
  return [dot(q, u), dot(q, axis), -dot(q, radial)];
}

function near(actual: number, expected: number, epsilon: number, label: string) {
  if (!(Math.abs(actual - expected) <= epsilon)) assert.fail(`${label}: ${actual} != ${expected}`);
}

const archive = buildBorageOriginalCymeBracts();
const mature = extractBorageReferenceMatureHead(archive);
const bud = buildBorageReferenceYoungHead();
const matureVertexById = new Map(mature.vertexIds.map((id, v) => [id, v]));
const firstDistalRow = 10;
const lastDistalRow = 18;
const centerColumn = 2;
const petals = Array.from({ length: 5 }, (_, petal) => {
  const rows = Array.from({ length: lastDistalRow - firstDistalRow + 1 }, (_, row) =>
    Array.from({ length: 5 }, (_, column) => (["inner", "outer"] as const).map((skin) => {
      const id = `borage-original/cluster/1/corolla/petal/${petal}/v/${skin}/${row + firstDistalRow}/${column}`;
      const v = matureVertexById.get(id);
      assert.ok(v !== undefined, `source chart has no ${id}`);
      return v;
    })));
  const tip = rows[rows.length - 1][centerColumn][0];
  const [x, , z] = at(mature.referencePosition, tip);
  const radius = Math.hypot(x, z);
  const radial: Vec = [x / radius, 0, z / radius];
  const tangent: Vec = [-radial[2], 0, radial[0]];
  return { rows, radial, tangent, tip };
});
const allowedPetal = new Uint8Array(mature.vertexIds.length);
for (const [petal, { rows }] of petals.entries()) {
  for (const row of rows) for (const [column, pair] of row.entries()) {
    if (column !== centerColumn) for (const v of pair) allowedPetal[v] = petal + 1;
  }
}

test("each posed head preserves its exact source triangles and all but two closed axes", () => {
  const archiveFaceById = new Map(archive.faceIds.map((id, f) => [id, f]));
  const headCount = new Map<string, { mature: number; bud: number }>();
  for (const head of heads) {
    const { id, owner, stage, cymeId, mount, vertexCount, faceStart, faceCount } = head;
    const donor = stage === "mature" ? mature : bud;
    const scale = mount.radius / (stage === "mature" ? 0.0085 : 0.0036);
    const originalOrigin = longerBudOrigins.get(id);
    if (originalOrigin) {
      assert.equal(stage, "bud");
      assert.deepEqual(mount.center, originalOrigin, `${id} keeps its original neck origin`);
      assert.equal(mount.radius, 0.0036, `${id} keeps its original inlet radius`);
    }
    const count = headCount.get(cymeId) ?? { mature: 0, bud: 0 };
    count[stage]++;
    headCount.set(cymeId, count);
    assert.equal(vertexCount, donor.vertexIds.length - sides, "no second copy of the 24 inlet pins");
    assert.equal(faceCount, donor.faceIds.length);
    assert.deepEqual(mount.center, head.site.controls[head.site.controls.length - 1]);
    near(dot(cross(mount.axis, mount.u), mount.v), 1, 5e-15, `${id} is not mirrored`);
    for (let j = 0; j < donor.vertexIds.length; j++) {
      const v = mounted(head, j), source = donor.vertexIds[j];
      if (j >= sides && (vertexIds[v] !== `${owner}/${source}` || vertexOwners[v] !== `${owner}/${donor.vertexOwners[j]}`))
        assert.fail(`Lost source identity at ${id}/${source}`);
      if (j < sides && vertexIds[v] === `${owner}/${source}`) assert.fail(`Copied a shared inlet pin: ${id}/${source}`);
      if (stage === "mature" && allowedPetal[j]) continue;
      const a = local(referencePosition, v, mount), b = local(position, v, mount);
      for (let k = 0; k < 3; k++) {
        const expected = scale * donor.referencePosition[3 * j + k] * (k === 1 && originalOrigin ? 1.14 : 1);
        if (!(Math.abs(a[k] - expected) < 2e-13 && Math.abs(b[k] - expected) < 8e-8))
          assert.fail(`Warped or misphased donor point ${id}/${source}`);
      }
    }
    const roles = new Set<string>();
    for (let j = 0; j < faceCount; j++) {
      const f = faceStart + j, source = donor.faceIds[j], sourceOwner = donor.faceOwners[j];
      if (faceIds[f] !== `${owner}/${source}` || faceOwners[f] !== `${owner}/${sourceOwner}`)
        assert.fail(`Lost donor face identity at ${id}/${source}`);
      roles.add(faceRoles[f]);
      if (stage === "mature") {
        const tissue = sourceOwner.split("/")[3];
        const expectedRole = sourceOwner.includes("/corolla/faucal-scale/") ? "faucal-scale" :
          tissue === "sepal" ? "calyx" : tissue;
        if (faceRoles[f] !== expectedRole) assert.fail(`Incorrect mature tissue material at ${id}/${source}`);
        const archived = archiveFaceById.get(source);
        assert.ok(archived !== undefined);
        for (let k = 0; k < 3; k++) {
          const actual = index[3 * f + k];
          const original = archive.vertexIds[archive.index[3 * archived + k]];
          if (actual !== mounted(head, donor.index[3 * j + k]) ||
              (actual >= carrier.vertexCount && vertexIds[actual] !== `${owner}/${original}`))
            assert.fail(`Mature tissue was replaced or rewound at ${id}/${source}`);
        }
      } else {
        if (faceRoles[f] !== bud.faceRoles[j]) assert.fail(`Wrong bud material role: ${source}`);
        for (let k = 0; k < 3; k++) if (index[3 * f + k] !== mounted(head, bud.index[3 * j + k]))
          assert.fail(`Bud tissue was replaced or rewound at ${id}/${source}`);
      }
    }
    if (stage === "mature") assert.deepEqual(roles, new Set(["calyx", "corolla", "faucal-scale", "androecium", "gynoecium"]));
  }
  assert.deepEqual([...headCount], [
    ["terminal", { mature: 3, bud: 4 }],
    ["upper-left", { mature: 3, bud: 4 }],
    ["middle-right", { mature: 3, bud: 4 }],
    ["lower-left", { mature: 2, bud: 4 }],
    [companion, { mature: 2, bud: 4 }],
    [crown, { mature: 3, bud: 0 }],
  ]);
  assert.deepEqual(heads.filter(({ cymeId }) => cymeId === companion).map(({ id }) => id), [
    "upper-right-inner-star", "upper-right-rear-drop", "upper-right-front-drop",
    "upper-right-under-arc", "upper-right-outer-star", "upper-right-return-tip",
  ]);
  assert.equal(new Set(vertexIds).size, vertexIds.length, "IDs do not alias between poses");
  assert.equal(new Set(faceIds).size, faceIds.length, "each posed triangle has one rooted ID");
  assert.deepEqual(portrait.matureDonor.vertexIds, mature.vertexIds);
  assert.deepEqual(portrait.matureDonor.faceIds, mature.faceIds);
  assert.deepEqual(portrait.matureDonor.rim, mature.rim);
  assert.deepEqual(portrait.matureDonor.rim.map((v) => portrait.matureDonor.vertexIds[v]),
    archive.calyx.rim.map((v) => archive.vertexIds[v]), "original pin IDs remain available as provenance");
});

test("three staggered left crown stars occupy the sparse band at both portrait angles", () => {
  const stars = heads.filter(({ cymeId, stage }) => cymeId === crown && stage === "mature");
  const rays = petals.map(({ rows }) => rows[0][centerColumn][0]);
  for (const p of [referencePosition, position]) {
    for (const yaw of [0, Math.PI / 4]) {
      let previousX = 0;
      for (const head of stars) {
        const center = mul(rays.reduce((sum, v) => add(sum, at(p, mounted(head, v))), [0, 0, 0] as Vec), 1 / rays.length);
        const x = Math.cos(yaw) * center[0] - Math.sin(yaw) * center[2];
        assert.ok(center[1] >= 0.69 && center[1] <= 0.84, `${head.id} stays in the deficient crown band`);
        assert.ok(x < previousX - 0.045, `${head.id} separates horizontally at ${yaw} radians`);
        previousX = x;
      }
      if (!yaw) assert.ok(previousX > -0.23 && previousX < -0.13, "front crown remains a short spray");
    }
  }
});

test("phase-aligned carrier and head faces own opposite edges on every true shared rim", () => {
  const nv = vertexIds.length;
  const edge = (a: number, b: number) => Math.min(a, b) * nv + Math.max(a, b);
  const seams = new Map<number, { head: Head; a: number; b: number; headFace?: number; shaftFace?: number }>();
  for (const head of heads) {
    const shaft = carrier.pedicels.find(({ id }) => id === head.id)!;
    assert.deepEqual(shaft.sections[shaft.sections.length - 1], head.mount.rim);
    const { rim, center, radius, u, v } = head.mount;
    for (let k = 0; k < sides; k++) {
      const a = rim[k], b = rim[(k + 1) % sides];
      assert.equal(vertexOwners[a], shaft.owner);
      assert.ok(!seams.has(edge(a, b)));
      seams.set(edge(a, b), { head, a, b });
      const theta = k * ((2 * Math.PI) / sides);
      const c = radius * Math.cos(theta), s = radius * Math.sin(theta);
      for (let j = 0; j < 3; j++) {
        const exact = center[j] + (u[j] * c + v[j] * s);
        assert.equal(referencePosition[3 * a + j], exact, `${head.id} keeps its carrier pin at phase ${k}`);
        assert.equal(position[3 * a + j], Math.fround(exact));
      }
    }
  }
  for (let c = 0; c < index.length; c++) {
    const a = index[c], b = index[c % 3 === 2 ? c - 2 : c + 1];
    const hit = seams.get(edge(a, b));
    if (!hit) continue;
    const f = Math.floor(c / 3);
    if (a === hit.a) {
      assert.equal(hit.headFace, undefined, "no extra cap or parallel shell at the rim");
      assert.ok(f >= hit.head.faceStart && f < hit.head.faceStart + hit.head.faceCount);
      hit.headFace = f;
    } else {
      assert.equal(hit.shaftFace, undefined, "one reverse shaft edge only");
      assert.ok(f < carrier.faceCount);
      assert.equal(faceOwners[f], vertexOwners[hit.a]);
      assert.equal(faceRoles[f], "pedicel");
      hit.shaftFace = f;
    }
  }
  for (const { headFace, shaftFace } of seams.values()) {
    assert.ok(headFace !== undefined && shaftFace !== undefined, "both tissues close every phase edge");
  }
});

test("mounted distal blades taper transversely without pinching their paired skins", () => {
  const range = (values: number[]) => Math.max(...values) - Math.min(...values);
  for (const p of [referencePosition, position]) {
    const epsilon = p === referencePosition ? 2e-13 : 8e-8;
    const widthRatios: number[][] = [];
    for (const head of heads) {
      if (head.stage !== "mature") continue;
      const tipRatios: number[] = [];
      const scale = head.mount.radius / 0.0085;
      for (const [petal, { rows, radial, tangent }] of petals.entries()) {
        for (const [row, columns] of rows.entries()) {
          const label = `${head.id} petal ${petal}, row ${row + firstDistalRow} (${p.constructor.name})`;
          const before = columns.map((pair) => pair.map((v) => mul(at(mature.referencePosition, v), scale)));
          const after = columns.map((pair) => pair.map((v) => local(p, mounted(head, v), head.mount)));
          for (const [column, pair] of after.entries()) {
            const original = before[column];
            const inner = sub(pair[0], original[0]), outer = sub(pair[1], original[1]);
            for (const offset of [inner, outer]) {
              near(offset[1], 0, epsilon, `${label}: axial position`);
              near(dot(offset, radial), 0, epsilon, `${label}: radial reach`);
            }
            near(dot(sub(inner, outer), tangent), 0, 2 * epsilon, `${label}: both skins move together`);
            assert.ok(pair[0][1] > pair[1][1], `${label}: open thickness at column ${column}`);
          }
          for (const skin of [0, 1]) {
            const old = before.map((pair) => dot(pair[skin], tangent));
            const next = after.map((pair) => dot(pair[skin], tangent));
            const sign = Math.sign(old[4] - old[0]);
            for (let column = 1; column < next.length; column++)
              assert.ok(sign * (next[column] - next[column - 1]) > 0, `${label}: skin ${skin} folds or collapses`);
            const ratio = (next[4] - next[0]) / (old[4] - old[0]);
            if (row + firstDistalRow === lastDistalRow) {
              assert.ok(ratio > 0.06 && ratio < 0.30, `${label}: tip-width ratio ${ratio}`);
              if (skin === 0) tipRatios.push(ratio);
            } else if (row + firstDistalRow >= 15) {
              assert.ok(ratio < 0.95, `${label}: narrowing must extend behind the terminal edge`);
            }
          }
        }
      }
      widthRatios.push(tipRatios);
    }
    assert.ok(widthRatios.some((ratios) => range(ratios) > 0.01), "the five petals are not one repeated profile");
    assert.ok(petals.some((_, petal) => range(widthRatios.map((ratios) => ratios[petal])) > 0.01),
      "the mature stars are not repeated copies of one contour");
  }
});

test("altered faces clear the actual mounted head tissues off their shared seams in both precisions", () => {
  for (const head of heads) {
    const { faceStart, faceCount, mount } = head;
    if (head.stage === "bud") {
      if (longerBudOrigins.has(head.id)) {
        verifyBractContacts(referencePosition, position, index.subarray(3 * faceStart, 3 * (faceStart + faceCount)),
          faceIds.slice(faceStart, faceStart + faceCount), Array.from({ length: faceCount }, (_, f) => f));
      }
      continue;
    }
    const scale = mount.radius / 0.0085;
    const moved = new Uint8Array(head.vertexCount);
    for (const [v, petal] of allowedPetal.entries()) {
      if (!petal) continue;
      const before = mul(at(mature.referencePosition, v), scale);
      const after = local(referencePosition, mounted(head, v), mount);
      if (Math.hypot(...sub(after, before)) > 2e-13) moved[v - sides] = petal;
    }
    const headIndex = index.subarray(3 * faceStart, 3 * (faceStart + faceCount));
    const headFaceIds = faceIds.slice(faceStart, faceStart + faceCount);
    const byPetal = Array.from({ length: petals.length }, (): number[] => []);
    for (let f = 0; f < faceCount; f++) {
      const a = headIndex[3 * f], b = headIndex[3 * f + 1], c = headIndex[3 * f + 2];
      const petal = moved[a - head.vertexStart] || moved[b - head.vertexStart] || moved[c - head.vertexStart];
      if (petal) byPetal[petal - 1].push(f);
      for (const p of [referencePosition, position]) {
        const normal = cross(sub(at(p, b), at(p, a)), sub(at(p, c), at(p, a)));
        const areaSquared = dot(normal, normal);
        if (!(areaSquared > 0 && Number.isFinite(areaSquared))) assert.fail(`Invalid area at ${headFaceIds[f]}`);
      }
    }
    for (const altered of byPetal) {
      assert.ok(altered.length > 0, `${head.id} has an unaltered petal`);
      // The exact oracle compares the changed triangles with every tissue in
      // this head, permitting contact only on a common indexed edge or vertex.
      verifyBractContacts(referencePosition, position, headIndex, headFaceIds, altered);
    }
  }
});

test("mounted silhouettes retain their spread and buds are narrow, genuinely returned sheaths", () => {
  for (const p of [referencePosition, position]) {
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      minX = Math.min(minX, p[i]);
      maxX = Math.max(maxX, p[i]);
    }
    near(maxX - minX, 0.69928, 0.003, "front width of the complete mounted portrait (H)");
  }
  for (const p of [referencePosition, position]) for (const head of heads) {
    if (head.stage === "mature") {
      const points = petals.map(({ tip }) => local(p, mounted(head, tip), head.mount));
      const span = Math.max(...points.flatMap((a) => points.map((b) => Math.hypot(a[0] - b[0], a[2] - b[2]))));
      assert.ok(span >= 0.074 && span <= 0.094, `${head.id} star span ${span} H`);
      continue;
    }
    const { sepalTips, corollaAperture, mount, vertexStart, vertexCount } = head;
    assert.equal(sepalTips?.length, 5);
    assert.equal(corollaAperture?.length, 20);
    const distal = Math.min(...sepalTips!.map((v) => local(p, v, mount)[1]));
    assert.ok(distal > 0.050);
    for (const v of corollaAperture!) assert.ok(local(p, v, mount)[1] < distal - 0.005);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = -Infinity;
    for (let j = vertexStart; j < vertexStart + vertexCount; j++) {
      const [x, y, z] = local(p, j, mount);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      maxY = Math.max(maxY, y);
    }
    if (longerBudOrigins.has(head.id)) {
      assert.ok(maxY > 0.058 && maxY < 0.060, `${head.id} axial reach ${maxY} H`);
    } else {
      assert.ok(maxY > 0.051 && maxY < 0.053, `${head.id} axial reach ${maxY} H`);
    }
    for (const width of [maxX - minX, maxZ - minZ]) {
      assert.ok(width > 0.0185 && width < 0.0215);
      assert.ok(maxY / width > 2.4, `${head.id} is a sheath, not a ball`);
    }
  }
});

test("only the two exposed closed buds gain 12–15% axial span, within photo projection intervals", () => {
  const byId = new Map(heads.map((head) => [head.id, head]));
  const projectedBody = (head: Head) => {
    const vertices = new Set<number>();
    for (let f = head.faceStart; f < head.faceStart + head.faceCount; f++) {
      if (head.stage === "mature" && faceRoles[f] !== "corolla") continue;
      for (let k = 0; k < 3; k++) vertices.add(index[3 * f + k]);
    }
    return [...vertices];
  };
  const buds = heads.filter(({ stage }) => stage === "bud").map((head) => ({ head, vertices: projectedBody(head) }));
  const upper = buds.find(({ head }) => head.id === "upper-left-splayed-tip")!;
  const middle = buds.find(({ head }) => head.id === "middle-right-under-arc")!;
  const lower = buds.find(({ head }) => head.id === "lower-left-rear-drop")!;
  const comparison = [
    { ...middle, star: projectedBody(byId.get("middle-right-outer")!), height: [0.058, 0.076], relative: [0.446, 0.768] },
    { ...lower, star: projectedBody(byId.get("lower-left-front-shoulder")!), height: [0.059, 0.076], relative: [0.557, 0.896] },
  ];
  const upperOriginal = [0.05264638, 0.05240185, 0.05149763]; // Original indexed front, +45°, and side.
  let donorLow = Infinity, donorHigh = -Infinity;
  for (let j = 1; j < bud.referencePosition.length; j += 3) {
    donorLow = Math.min(donorLow, bud.referencePosition[j]);
    donorHigh = Math.max(donorHigh, bud.referencePosition[j]);
  }
  const projectedSpan = (p: PointStream, vertices: number[], yaw: number) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const x = vertices.map((v) => c * p[3 * v] - s * p[3 * v + 2]);
    let diameter2 = 0;
    for (let i = 0; i < vertices.length; i++) {
      const y = p[3 * vertices[i] + 1];
      for (let j = 0; j < i; j++) {
        const dx = x[i] - x[j], dy = y - p[3 * vertices[j] + 1];
        diameter2 = Math.max(diameter2, dx * dx + dy * dy);
      }
    }
    return Math.sqrt(diameter2);
  };
  for (const p of [referencePosition, position]) {
    const elongated: string[] = [];
    for (const { head, vertices } of buds) {
      let lo = Infinity, hi = -Infinity;
      for (const v of vertices) {
        const y = local(p, v, head.mount)[1];
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      const ratio = (hi - lo) / ((donorHigh - donorLow) * head.mount.radius / 0.0036);
      if (Math.abs(ratio - 1) < 2e-6) continue;
      assert.ok(ratio >= 1.12 && ratio <= 1.15, `${head.id} mounted axial span ratio ${ratio}`);
      elongated.push(head.id);
    }
    assert.deepEqual(elongated, [...longerBudOrigins.keys()]);
    for (const [i, yaw] of [0, Math.PI / 4, Math.PI / 2].entries()) {
      near(projectedSpan(p, upper.vertices, yaw), upperOriginal[i], 2e-7, `unchanged upper-left projection at yaw ${yaw}`);
      for (const { head, vertices, star, height, relative } of comparison) {
        // Compare the solid mesh, excluding fringe, in authored crop units. The photo supplies intervals, not a calibrated view.
        const span = projectedSpan(p, vertices, yaw);
        const ratio = span / projectedSpan(p, star, yaw);
        assert.ok(span >= height[0] && span <= height[1], `${head.id} projected diameter at yaw ${yaw}: ${span} H`);
        assert.ok(ratio >= relative[0] && ratio <= relative[1], `${head.id} projected bud-to-star ratio at yaw ${yaw}: ${ratio}`);
      }
    }
  }
});

test("all mounted heads clear other heads and shafts offseam in both precision streams", () => {
  const byId = new Map(heads.map((head) => [head.id, head]));
  const shaftById = new Map(carrier.pedicels.map(({ id, owner }) => [id, owner]));
  for (const [clearance, p] of [[portrait.clearance.float64, referencePosition], [portrait.clearance.float32, position]] as const) {
    const check = (pair: typeof clearance.crossHead, kind: "head" | "own" | "foreign") => {
      assert.ok(pair, `missing ${kind} nearest pair`);
      const { head, other, headFace, otherFace, distance } = pair;
      assert.ok(distance > 0, `${kind} contact: ${faceIds[headFace]} / ${faceIds[otherFace]}`);
      const a = byId.get(head)!;
      assert.ok(headFace >= a.faceStart && headFace < a.faceStart + a.faceCount);
      assert.equal(head === other, kind === "own");
      if (kind === "head") {
        const b = byId.get(other)!;
        assert.ok(otherFace >= b.faceStart && otherFace < b.faceStart + b.faceCount);
      } else {
        assert.equal(faceOwners[otherFace], shaftById.get(other));
      }
      const verts = (f: number) => [index[3 * f], index[3 * f + 1], index[3 * f + 2]];
      const av = verts(headFace), bv = verts(otherFace);
      assert.ok(!av.some((v) => bv.includes(v)), "the permitted shared rim is not a clearance witness");
      const ap = av.map((v) => at(p, v)), bp = bv.map((v) => at(p, v));
      const upper = Math.min(...ap.flatMap((a) => bp.map((b) => Math.hypot(...sub(a, b)))));
      const lower = Math.hypot(...[0, 1, 2].map((k) => {
        const a = ap.map((v) => v[k]), b = bp.map((v) => v[k]);
        return Math.max(0, Math.min(...a) - Math.max(...b), Math.min(...b) - Math.max(...a));
      }));
      assert.ok(distance >= lower - 1e-12 && distance <= upper + 1e-12, `${kind} distance outside witness bounds`);
    };
    assert.deepEqual(clearance.ownNecks.map((pair) => pair?.head), heads.map(({ id }) => id));
    for (const pair of clearance.ownNecks) check(pair, "own");
    check(clearance.foreignNeck, "foreign");
    check(clearance.crossHead, "head");
  }
  const { float64, float32 } = portrait.clearance;
  for (const [a, b] of [
    [float64.foreignNeck, float32.foreignNeck], [float64.crossHead, float32.crossHead],
    ...float64.ownNecks.map((pair, i) => [pair, float32.ownNecks[i]]),
  ]) near(a!.distance, b!.distance, 1.5e-7, "quantization did not introduce a different clearance scale");
});

test("both crown arches and lengthened buds clear final surfaces not covered by the builder's gates", () => {
  const isCrownArch = (id: string) => id === companion || id === crown;
  const branchOwners = new Set(carrier.attachments.filter(({ id }) => isCrownArch(id))
    .flatMap(({ childOwner, collarOwner }) => [childOwner, collarOwner!]));
  const woodOwners = new Set([
    carrier.trunk.owner, ...carrier.cymes.map(({ owner }) => owner),
    ...carrier.attachments.flatMap(({ collarOwner }) => collarOwner ? [collarOwner] : []),
  ]);
  const shafts = new Map(carrier.pedicels.map((shaft) => [shaft.id, shaft]));
  const newShafts = carrier.pedicels.filter(({ cymeId }) => isCrownArch(cymeId));
  const collars = new Set(carrier.pedicels.map(({ root }) => root.collarOwner));
  const newCollars = new Set(newShafts.map(({ root }) => root.collarOwner));
  const inspectedShafts = carrier.pedicels.filter(({ cymeId, id }) => isCrownArch(cymeId) || longerBudOrigins.has(id));
  const relevant = new Set([...woodOwners, ...collars, ...inspectedShafts.map(({ owner }) => owner)]);
  const byOwner = new Map<string, number[]>();
  for (let f = 0; f < carrier.faceCount; f++) {
    const owner = faceOwners[f];
    if (!relevant.has(owner)) continue;
    const faces = byOwner.get(owner);
    if (faces) faces.push(f);
    else byOwner.set(owner, [f]);
  }

  // Cull only disjoint boxes enclosing both streams; all remaining decisions
  // use the existing exact triangle predicate, with the original shared indices.
  const boxes = new Float64Array(2 * index.length);
  function chart(faces: number[]) {
    const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity];
    for (const f of faces) {
      const a = 3 * index[3 * f], b = 3 * index[3 * f + 1], c = 3 * index[3 * f + 2];
      for (let k = 0; k < 3; k++) {
        const u = a + k, v = b + k, w = c + k;
        const min = Math.min(referencePosition[u], referencePosition[v], referencePosition[w], position[u], position[v], position[w]);
        const max = Math.max(referencePosition[u], referencePosition[v], referencePosition[w], position[u], position[v], position[w]);
        boxes[6 * f + k] = min;
        boxes[6 * f + k + 3] = max;
        lo[k] = Math.min(lo[k], min);
        hi[k] = Math.max(hi[k], max);
      }
    }
    return { faces, lo, hi };
  }
  function exactBetween(a: ReturnType<typeof chart>, b: ReturnType<typeof chart>) {
    if (a.lo.some((lo, k) => lo > b.hi[k] || b.lo[k] > a.hi[k])) return;
    const near = (from: typeof a, to: typeof b) => from.faces.filter((f) =>
      to.lo.every((lo, k) => lo <= boxes[6 * f + k + 3] && boxes[6 * f + k] <= to.hi[k]));
    // Keep donor tissue on the candidate side: inherited pairs within it
    // are not part of this cross-tissue contact check.
    const patch = near(a, b);
    if (!patch.length) return;
    const candidates = near(b, a);
    if (!candidates.length) return;
    const faces = [...patch, ...candidates];
    const packed = index instanceof Uint16Array ? new Uint16Array(3 * faces.length) : new Uint32Array(3 * faces.length);
    for (const [i, f] of faces.entries()) {
      for (let k = 0; k < 3; k++) packed[3 * i + k] = index[3 * f + k];
    }
    verifyBractContacts(referencePosition, position, packed, faces.map((f) => faceIds[f]), patch.map((_, i) => i));
  }

  const wood = [...woodOwners].map((owner) => ({ owner, chart: chart(byOwner.get(owner)!) }));
  for (const [i, a] of wood.entries()) for (let j = i + 1; j < wood.length; j++) {
    const b = wood[j];
    if (branchOwners.has(a.owner)) exactBetween(a.chart, b.chart);
    else if (branchOwners.has(b.owner)) exactBetween(b.chart, a.chart);
  }
  const collarCharts = [...collars].map((owner) => ({ owner, chart: chart(byOwner.get(owner)!) }));
  for (const head of heads) {
    const added = isCrownArch(head.cymeId) || longerBudOrigins.has(head.id);
    const tissue = chart(Array.from({ length: head.faceCount }, (_, i) => head.faceStart + i));
    for (const a of wood) if (added || branchOwners.has(a.owner)) exactBetween(a.chart, tissue);
    for (const a of collarCharts) if (added || newCollars.has(a.owner)) exactBetween(a.chart, tissue);
    if (added) {
      // The production nearest-neck report excludes incident faces entirely.
      // Their indexed weld is allowed, but an overlap outside it is not.
      const rim = new Set(head.mount.rim);
      const incident = (f: number) => rim.has(index[3 * f]) || rim.has(index[3 * f + 1]) || rim.has(index[3 * f + 2]);
      exactBetween(chart(byOwner.get(shafts.get(head.id)!.owner)!.filter(incident)), chart(tissue.faces.filter(incident)));
    }
  }
});
