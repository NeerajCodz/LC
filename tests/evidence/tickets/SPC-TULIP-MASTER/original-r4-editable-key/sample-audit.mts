import assert from "node:assert/strict";
import { buildTulipOriginalPose } from "../../../../../packages/geometry/src/tulip/original-pose/index.mjs";
import { buildTulipOriginalStamens } from "../../../../../packages/geometry/src/tulip/original-stamens/index.mjs";
import { axes, normal } from "../../../../../packages/geometry/tests/tulip-original-inner-whorl/fixture.mjs";
import { profiles } from "../../../../../packages/geometry/tests/tulip-original-inner-whorl/section.mjs";
import {
  custody, dot, edge, size, sub, topology, xyz, type P,
} from "../../../../../packages/geometry/tests/tulip-original-rooted/audit.mjs";
import { exactContacts, verifyContactRefusals } from "./exact-contacts.mjs";

export const weights = [0.25, 0.5, 0.75, 0, 1] as const;
export const keyName = "cup-inward-2";
export const stage = "stamens-original-R4";
export const authoredUnit = "authored-R";
export const vertices = 16_731;
export const faces = 33_458;
export const edges = 50_187;
const movedVertices = 5_426;
const ownerPrefix = "tulip-original/";
const stem = ownerPrefix + "stem";
const receptacle = ownerPrefix + "receptacle";
const seamsExpected = [
  ["leaf/lower", 32, stem], ["leaf/upper", 30, stem],
  ["tepal/outer/0", 8, receptacle], ["tepal/outer/1", 8, receptacle],
  ["tepal/outer/2", 8, receptacle], ["tepal/inner/0", 8, receptacle],
  ["tepal/inner/1", 8, receptacle], ["tepal/inner/2", 8, receptacle],
  ["pistil", 32, receptacle], ["stamen/0", 6, receptacle],
  ["stamen/1", 6, receptacle], ["stamen/2", 6, receptacle],
  ["stamen/3", 6, receptacle], ["stamen/4", 6, receptacle],
  ["stamen/5", 6, receptacle],
] as const;

type Native = ReturnType<typeof buildTulipOriginalStamens>;
const streams = ["referencePosition", "position"] as const;

export function floatJson(p: P) {
  // JSON.stringify otherwise erases the sign of zero in the raw key blocks.
  return `[${Array.from(p, (x) => Object.is(x, -0) ? "-0.0" : String(x)).join(",")}]`;
}

function blend<T extends P>(a: T, b: T, weight: number): T {
  if (weight === 0) return a;
  if (weight === 1) return b;
  const mixed = a.slice();
  for (let k = 0; k < a.length; k++)
    if (a[k] !== b[k]) mixed[k] = a[k] + weight * (b[k] - a[k]);
  return mixed as T;
}

function exactSeams(m: Native) {
  const seams = [
    ...m.leaves.map(({ owner, root: { rim, edges } }) => ({ owner, rim, edges })),
    ...[...m.tepals, ...m.innerTepals, m.pistil, ...m.stamens]
      .map(({ owner, rim, edges }) => ({ owner, rim, edges })),
  ];
  const owners = new Set(seamsExpected.map(([name]) => ownerPrefix + name));
  const allowed = new Set([...owners, stem, receptacle, ownerPrefix + "planting-cut"]);
  assert.deepEqual(new Set(m.vertexOwners), allowed);
  assert.deepEqual(new Set(m.faceOwners), allowed);
  assert.deepEqual(seams.map(({ owner }) => owner), [...owners]);
  const result = topology(m, m.position);
  assert.equal(result.summary.e, edges);
  const witnessed = new Set<number>();
  const seamEdgeCounts: Record<string, number> = {};
  for (const [i, [name, count, retained]] of seamsExpected.entries()) {
    const { owner, rim, edges: mates } = seams[i];
    assert.equal(owner, ownerPrefix + name);
    assert.equal(rim.length, count);
    assert.equal(mates.length, count);
    assert.equal(new Set(rim).size, count);
    seamEdgeCounts[owner] = count;
    for (const [j, a] of rim.entries()) {
      const b = rim[(j + 1) % count];
      const pair = edge(a, b);
      const uses = result.edges.get(pair);
      const inserted = uses?.find((u) => u?.a === a && u.b === b);
      const outer = uses?.find((u) => u?.a === b && u.b === a);
      assert.ok(inserted && outer && !witnessed.has(pair), `wrong oriented seam ${owner}`);
      assert.equal(m.vertexOwners[a], retained);
      assert.equal(m.faceOwners[outer.f], retained);
      assert.equal(m.faceOwners[inserted.f], owner);
      assert.equal(m.faceIds[outer.f], mates[j].retainedFace);
      assert.equal(m.faceIds[inserted.f], mates[j].insertedFace);
      witnessed.add(pair);
    }
  }
  for (const [edge, [a, b]] of result.edges) {
    assert.ok(b);
    const x = m.faceOwners[a.f];
    const y = m.faceOwners[b.f];
    if (x !== y && (owners.has(x) || owners.has(y)))
      assert.ok(witnessed.has(edge), `unwitnessed ownership boundary: ${x} x ${y}`);
  }
  return { seams, seamEdgeCounts };
}

function chartsAndProtection(m: Native) {
  const movable = new Set<number>();
  assert.equal(m.tepals.length, 3);
  assert.equal(m.innerTepals.length, 3);
  const charts = [...m.tepals, ...m.innerTepals].map((tepal, i) => {
    const { owner, rim, throat, sections, tip } = tepal;
    const { local } = axes(m, m.referencePosition, rim);
    const spans = sections.map((row) => {
      const lateral = row.map((v) => local(xyz(m.referencePosition, v))[1]);
      return Math.max(...lateral) - Math.min(...lateral);
    });
    const halfShoulder = Math.max(...spans) / 2;
    const knee = spans.findIndex((span) => span >= halfShoulder);
    assert.ok(knee >= 0 && knee < sections.length - 1, `invalid insertion fan: ${owner}`);
    for (const v of [...sections.slice(knee + 1).flat(), tip]) {
      assert.equal(m.vertexOwners[v], owner);
      assert.ok(!movable.has(v), `shared free blade index: ${v}`);
      movable.add(v);
    }
    const faceIndices: number[] = [];
    for (const [f, candidate] of m.faceOwners.entries())
      if (candidate === owner) faceIndices.push(f);
    return { owner, rim, throat, sections, tip, knee, inner: i >= 3, faceIndices };
  });
  assert.equal(movable.size, movedVertices);
  for (const { rim, throat, sections, knee } of charts)
    for (const v of [...rim, ...throat, ...sections.slice(0, knee + 1).flat()])
      assert.ok(!movable.has(v), `movable insertion index: ${v}`);
  const protectedIndices = [...m.vertexIds.keys()].filter((i) => !movable.has(i));
  return { charts, protectedIndices, movable };
}

export function prepareSource() {
  const basis = buildTulipOriginalStamens();
  const { poseCandidate: basisName, ...selected } = buildTulipOriginalPose("r4");
  const { poseCandidate, ...target } = buildTulipOriginalPose(keyName);
  assert.equal(basisName, "r4");
  assert.equal(poseCandidate, keyName);
  assert.deepEqual(selected, basis, "R4 selector differs from the original neutral");
  assert.deepEqual(target, {
    ...basis, position: target.position, referencePosition: target.referencePosition,
  }, "coordinate trial changed original R4 topology or identities");
  assert.equal(basis.vertexIds.length, vertices);
  assert.equal(basis.faceIds.length, faces);
  assert.equal(basis.stage, stage);
  assert.equal(basis.units, authoredUnit);
  assert.equal(basis.root.kind, "above-ground-shoot-datum");
  assert.equal(basis.root.belowGround, "not-modeled");
  assert.deepEqual(basis.taxon, { name: "Tulipa gesneriana", wfo: "wfo-0000743525" });
  assert.deepEqual(basis.head.ports, []);
  assert.equal(basis.stamens.length, 6);
  custody(basis);
  custody(target);
  const { seams, seamEdgeCounts } = exactSeams(basis);
  const { charts, protectedIndices, movable } = chartsAndProtection(basis);
  for (const { rim } of seams)
    for (const i of rim)
      assert.ok(!movable.has(i), `unprotected seam index: ${i}`);
  const neutral = JSON.stringify({
    schema: "lc.tulip-r4-pilot/1", stage, authoredUnit, triangles: Array.from(basis.index),
    vertexIds: basis.vertexIds, vertexOwners: basis.vertexOwners,
    faceIds: basis.faceIds, faceOwners: basis.faceOwners, seams,
  });
  return {
    basis, target, charts, movable, protectedIndices, seamEdgeCounts,
    neutral: `${neutral.slice(0, -1)},"positions":${floatJson(basis.position)}}\n`,
  };
}
type Source = ReturnType<typeof prepareSource>;

function audit(
  source: Source, p: P, base: P, weight: number, label: string,
  prior?: P, evaluated = false,
) {
  try {
    assert.equal(p.length, base.length);
    assert.ok(p.every(Number.isFinite), "nonfinite sampled position");
    const { basis, charts, movable } = source;
    let changed = 0;
    let maxTravel = 0;
    const eq = evaluated ? (a: number, b: number) => a === b : Object.is;
    for (const [i, id] of basis.vertexIds.entries()) {
      const j = 3 * i;
      const moved = !(eq(p[j], base[j]) && eq(p[j + 1], base[j + 1]) && eq(p[j + 2], base[j + 2]));
      if (!movable.has(i) || weight === 0) {
        assert.ok(!moved, `moved protected vertex: ${id}`);
      } else {
        assert.ok(moved, `missing free blade travel: ${id}`);
        changed++;
        const travel = size(sub(xyz(p, i), xyz(base, i)));
        assert.ok(travel < 0.25, `excessive travel: ${id}`);
        maxTravel = Math.max(maxTravel, travel);
      }
    }
    assert.equal(changed, weight === 0 ? 0 : movedVertices);
    const { summary: topologySummary } = topology(basis, p);
    const sections = charts.map(({ owner, rim, inner, sections, tip, faceIndices }) => {
      const { local } = axes(basis, base, rim);
      const distal = sections[Math.floor(sections.length * 0.75)];
      const tipTravel = local(xyz(base, tip))[0] - local(xyz(p, tip))[0];
      const bladeTravel = distal.reduce((travel, i) =>
        travel + (local(xyz(base, i))[0] - local(xyz(p, i))[0]), 0) / distal.length;
      if (weight !== 0)
        assert.ok(tipTravel > 0.002 && bladeTravel > 0.001, `no inward blade and tip travel: ${owner}`);
      for (const f of faceIndices)
        assert.ok(dot(normal(basis, base, f), normal(basis, p, f)) > 0,
          `reversed sampled triangle: ${basis.faceIds[f]}`);
      // R4 is a structural extension of the R2 section oracle's input;
      // profiles uses the same frame, owner, triangle and identity data.
      type SectionGeometry = Parameters<typeof profiles>[0];
      const sectionsMesh: Pick<SectionGeometry, "head" | "index" | "faceOwners" | "faceIds"> = basis;
      return { owner, tipTravel, bladeTravel,
        ...profiles(sectionsMesh as SectionGeometry, p, 0.6, owner, rim, inner) };
    });
    return { changed, maxTravel, topology: topologySummary, sections,
      contacts: exactContacts(basis, p, prior) };
  } catch (cause) {
    throw new Error(`${label} at ${weight}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
}

export function auditSource(source: Source) {
  verifyContactRefusals();
  const { basis, target } = source;
  const baseAudits = streams.map((stream) =>
    audit(source, basis[stream], basis[stream], 0, stream));
  return weights.map((weight) => {
    const f64 = blend(basis.referencePosition, target.referencePosition, weight);
    const f32 = blend(basis.position, target.position, weight);
    return { weight, f64, f32,
      float64: weight === 0 ? baseAudits[0] :
        audit(source, f64, basis.referencePosition, weight, "native Float64", basis.referencePosition),
      float32: weight === 0 ? baseAudits[1] :
        audit(source, f32, basis.position, weight, "native Float32", basis.position),
    };
  });
}

export function auditEvaluated(
  source: Source, sample: ReturnType<typeof auditSource>[number], raw: unknown,
) {
  const { weight, f32, f64 } = sample;
  const a = source.basis.position;
  const b = source.target.position;
  assert.ok(Array.isArray(raw) && raw.length === a.length, `bad evaluated positions at ${weight}`);
  const p = new Float32Array(raw.length);
  let maxErrorFromFloat32 = 0;
  let maxErrorFromFloat64 = 0;
  let signedZeroDifferences = 0;
  for (let i = 0; i < p.length; i++) {
    const v: unknown = raw[i];
    assert.ok(typeof v === "number" && Number.isFinite(v) && Object.is(v, Math.fround(v)),
      `not an evaluated Float32 word at ${weight}, component ${i}`);
    const delta = Math.fround(b[i] - a[i]);
    const separate = Math.fround(a[i] + Math.fround(weight * delta));
    const fused = Math.fround(a[i] + weight * delta);
    // Relative key application uses a Float32 delta and multiply-add. Permit
    // the two IEEE operation orders, not a spatial epsilon or an adjusted key.
    if (v !== separate && v !== fused)
      throw new Error(`relative-key arithmetic mismatch at ${weight}: ${source.basis.vertexIds[Math.floor(i / 3)]}[${i % 3}]`);
    if (v === 0 && f32[i] === 0 && !Object.is(v, f32[i])) signedZeroDifferences++;
    maxErrorFromFloat32 = Math.max(maxErrorFromFloat32, Math.abs(v - f32[i]));
    maxErrorFromFloat64 = Math.max(maxErrorFromFloat64, Math.abs(v - f64[i]));
    p[i] = v;
  }
  return { maxErrorFromFloat32, maxErrorFromFloat64, signedZeroDifferences,
    ...audit(source, p, a, weight, "Blender evaluated Float32", f32, true) };
}
