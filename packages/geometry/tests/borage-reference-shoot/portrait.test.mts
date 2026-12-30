import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageOriginalCymeBracts } from "../../src/borage/first-cyme-bract/index.mjs";
import { buildBorageReferenceYoungHead } from "../../src/borage/reference-head/young.mjs";
import { extractBorageReferenceMatureHead } from "../../src/borage/reference-head/mature.mjs";
import { buildBorageReferencePortrait } from "../../src/borage/reference-shoot/portrait.mjs";
import { cross, sub, type Vec } from "../../src/borage/rooted-fork/path.mjs";

const portrait = buildBorageReferencePortrait({ precision: "float64" });
const { referencePosition, position, index, faceIds, faceOwners, faceRoles, vertexIds, vertexOwners, heads, carrier } = portrait;
const sides = 24;
type PointStream = Float64Array | Float32Array;
type Head = typeof heads[number];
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

test("each posed head uses all and only its exact source triangles and a single scale", () => {
  const archive = buildBorageOriginalCymeBracts();
  const mature = extractBorageReferenceMatureHead(archive);
  const bud = buildBorageReferenceYoungHead();
  const archiveFaceById = new Map(archive.faceIds.map((id, f) => [id, f]));
  const headCount = new Map<string, { mature: number; bud: number }>();
  for (const head of heads) {
    const { id, owner, stage, cymeId, mount, vertexCount, faceStart, faceCount } = head;
    const donor = stage === "mature" ? mature : bud;
    const scale = mount.radius / (stage === "mature" ? 0.0085 : 0.0036);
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
      const a = local(referencePosition, v, mount), b = local(position, v, mount);
      for (let k = 0; k < 3; k++) {
        const expected = scale * donor.referencePosition[3 * j + k];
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
  ]);
  assert.equal(new Set(vertexIds).size, vertexIds.length, "IDs do not alias between poses");
  assert.equal(new Set(faceIds).size, faceIds.length, "each posed triangle has one rooted ID");
  assert.deepEqual(portrait.matureDonor.rim.map((v) => portrait.matureDonor.vertexIds[v]),
    archive.calyx.rim.map((v) => archive.vertexIds[v]), "original pin IDs remain available as provenance");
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
      const theta = (2 * Math.PI * k) / sides;
      for (let j = 0; j < 3; j++) {
        const exact = center[j] + radius * (u[j] * Math.cos(theta) + v[j] * Math.sin(theta));
        const actual = referencePosition[3 * a + j];
        near(actual, exact, 2e-15, `${head.id} phase ${k}`);
        assert.equal(position[3 * a + j], Math.fround(actual));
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

test("mounted silhouettes remain broad stars and narrow, genuinely returned buds", () => {
  const petalTips = portrait.matureDonor.vertexIds.flatMap((id, v) =>
    /\/corolla\/petal\/[0-4]\/v\/inner\/18\/2$/.test(id) ? [v] : []);
  assert.equal(petalTips.length, 5);
  for (const p of [referencePosition, position]) for (const head of heads) {
    if (head.stage === "mature") {
      const points = petalTips.map((v) => local(p, mounted(head, v), head.mount));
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
    assert.ok(maxY > 0.051 && maxY < 0.053);
    for (const width of [maxX - minX, maxZ - minZ]) {
      assert.ok(width > 0.0185 && width < 0.0215);
      assert.ok(maxY / width > 2.4, `${head.id} is a sheath, not a ball`);
    }
  }
});

test("nearest-pair witnesses point to real disjoint triangles in both precision streams", () => {
  const byId = new Map(heads.map((head) => [head.id, head]));
  const shaftById = new Map(carrier.pedicels.map(({ id, owner }) => [id, owner]));
  for (const [clearance, p] of [[portrait.clearance.float64, referencePosition], [portrait.clearance.float32, position]] as const) {
    const check = (pair: typeof clearance.crossHead, kind: "head" | "own" | "foreign") => {
      assert.ok(pair, `missing ${kind} nearest pair`);
      const { head, other, headFace, otherFace, distance } = pair;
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
