import { pointAt } from "../first-cyme-bract/contacts.mjs";
import type { buildBorageReferencePortraitBristles } from "../reference-shoot/portrait-bristles.mjs";
import type { buildBorageReferencePortrait } from "../reference-shoot/portrait.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../rooted-fork/path.mjs";

type Portrait = ReturnType<typeof buildBorageReferencePortrait>;
type Head = Portrait["heads"][number];
type Pair = Readonly<{ inner: number; outer: number }>;
type Stage = "folded" | "intermediate" | "open";
type Pose = { vertices: Uint32Array; referencePosition: Float64Array };
type SepalChart = ReturnType<typeof prepareSepal>["chart"];
type SepalWhorl = {
  head: Head;
  sepals: readonly SepalChart[];
  faces: readonly number[];
  pose: (stage: Stage) => Pose;
};

const site = "apex-front-shoulder";
const mature = "borage-original/cluster/1";
// The mounted mature-calyx charts retain the donor outlet's winding and phase.
const lobeCount = 5;
const outletPitch = 12;
const outletHalfWidth = 3;
const outletSectorCount = lobeCount * outletPitch;
const hingeRow = 2;
const tipDegrees = { folded: 78, intermediate: 39 };
const open: Pose = { vertices: new Uint32Array(0), referencePosition: new Float64Array(0) };
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function rotation(axis: Vec, radians: number) {
  const c = Math.cos(radians), s = Math.sin(radians);
  return (v: Vec) => add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
}

function prepareSepal(
  { index, vertexIds, referencePosition }: Portrait,
  head: Head,
  lobe: number,
  owner: string,
  faces: readonly number[],
) {
  const calyx = `${head.owner}/${mature}/calyx`;
  const pins = new Map<string, number>();
  for (const f of faces) {
    for (let j = 3 * f; j < 3 * f + 3; j++) pins.set(vertexIds[index[j]], index[j]);
  }
  function pair(inner: string, outer: string): Pair {
    const a = pins.get(inner), b = pins.get(outer);
    if (a === undefined || b === undefined) throw new Error(`Missing mounted Borage sepal pair: ${inner} / ${outer}`);
    return { inner: a, outer: b };
  }
  const rows: Pair[][] = [Array.from({ length: 2 * outletHalfWidth + 1 }, (_, i) => {
    const sector = (outletSectorCount + lobe * outletPitch + i - outletHalfWidth) % outletSectorCount;
    return pair(`${calyx}/v/outlet-inner/${sector}`, `${calyx}/v/outlet-outer/${sector}`);
  })];
  for (let r = 0; pins.has(`${owner}/v/outer/${r}/0`); r++) {
    const row: Pair[] = [];
    for (let c = 0; pins.has(`${owner}/v/outer/${r}/${c}`); c++)
      row.push(pair(`${owner}/v/inner/${r}/${c}`, `${owner}/v/outer/${r}/${c}`));
    rows.push(row);
  }
  const count = rows.reduce((n, row) => n + 2 * row.length, 0);
  if (count !== pins.size || rows.length <= hingeRow + 1)
    throw new Error(`Unexpected paired Borage sepal chart: ${owner}`);

  const centers = rows.map((row) => {
    const { inner, outer } = row[row.length >> 1];
    return mul(add(pointAt(referencePosition, inner), pointAt(referencePosition, outer)), 0.5);
  });
  const transverse = unit(cross(sub(centers[0], head.mount.center), head.mount.axis));
  const chords: { delta: Vec; step: number }[] = [];
  let length = 0, moving = 0;
  for (let r = hingeRow + 1; r < rows.length; r++) {
    const delta = sub(centers[r], centers[r - 1]);
    const step = Math.hypot(...delta);
    chords.push({ delta, step });
    length += step;
    moving += 2 * rows[r].length;
  }
  const vertices = new Uint32Array(moving);
  let j = 0;
  for (let r = hingeRow + 1; r < rows.length; r++) {
    for (const { inner, outer } of rows[r]) {
      vertices[j++] = inner;
      vertices[j++] = outer;
    }
  }

  function writePose(stage: Exclude<Stage, "open">, positions: Float64Array, start = 0) {
    // The bend angle starts with zero slope and grows toward the tip. Rotate
    // each original centerline chord inward (no shortening),
    // then rotate the whole row about that transported center. Both skins
    // receive the same rigid row transform, including their thickness vector.
    const tipAngle = tipDegrees[stage] * Math.PI / 180;
    const bend = (distance: number) => tipAngle * (distance / length) ** 2;
    let center = centers[hingeRow], distance = 0, offset = 0;
    for (const [i, { delta: chord, step }] of chords.entries()) {
      const r = hingeRow + 1 + i;
      center = add(center, rotation(transverse, bend(distance + step / 2))(chord));
      distance += step;
      const turn = rotation(transverse, bend(distance));
      for (let end = offset + 2 * rows[r].length; offset < end; offset++) {
        const delta = sub(pointAt(referencePosition, vertices[offset]), centers[r]);
        positions.set(add(center, turn(delta)), 3 * (start + offset));
      }
    }
  }

  function pose(stage: Stage): Pose {
    if (stage === "open") return open;
    const positions = new Float64Array(3 * vertices.length);
    writePose(stage, positions);
    return { vertices, referencePosition: positions };
  }

  return { chart: { head, owner, rows: rows as readonly (readonly Pair[])[], faces, pose }, vertices, writePose };
}

/** Detached local curl at one mature reference head. The default poses only
 * sepal zero; "all" poses the entire sepal whorl together. The original inlet,
 * calyx shoulder, basal strips, corolla and reproductive organs remain fixed.
 * "Folded" names the strongest sepal curl, not a fully folded flower. */
export function prepareBorageReferenceSepalStage(portrait: Portrait): SepalChart;
export function prepareBorageReferenceSepalStage(portrait: Portrait, scope: "all"): SepalWhorl;
export function prepareBorageReferenceSepalStage(portrait: Portrait, scope?: "all"): SepalChart | SepalWhorl {
  const head = portrait.heads.find((h) => h.id === site && h.stage === "mature");
  if (!head) throw new Error(`Missing mature Borage head at ${site}`);

  const owners = Array.from({ length: scope === "all" ? lobeCount : 1 }, (_, lobe) => `${head.owner}/${mature}/sepal/${lobe}`);
  const facesByOwner = new Map(owners.map((owner) => [owner, [] as number[]]));
  const { faceOwners } = portrait;
  for (let f = head.faceStart, end = f + head.faceCount; f < end; f++)
    facesByOwner.get(faceOwners[f])?.push(f);
  const controls = owners.map((owner, lobe) => prepareSepal(portrait, head, lobe, owner, facesByOwner.get(owner)!));
  if (scope !== "all") return controls[0].chart;

  const vertices = new Uint32Array(controls.reduce((n, control) => n + control.vertices.length, 0));
  let offset = 0;
  const offsets = controls.map((control) => {
    const start = offset;
    vertices.set(control.vertices, start);
    offset += control.vertices.length;
    return start;
  });

  function pose(stage: Stage): Pose {
    if (stage === "open") return open;
    const positions = new Float64Array(3 * vertices.length);
    for (const [i, control] of controls.entries()) control.writePose(stage, positions, offsets[i]);
    return { vertices, referencePosition: positions };
  }

  return { head, sepals: controls.map(({ chart }) => chart), faces: controls.flatMap(({ chart }) => chart.faces), pose };
}

/** Materialize only on request. All index, ID, and owner streams still come
 * from the mounted portrait. The empty open pose returns its exact streams. */
export function assembleBorageReferenceSepalStage({ referencePosition, position }: Pick<Portrait, "referencePosition" | "position">, pose: Pose) {
  if (pose.vertices.length === 0) return { referencePosition, position };
  const exact = referencePosition.slice(), emitted = position.slice();
  for (const [j, v] of pose.vertices.entries()) {
    for (let k = 0; k < 3; k++) {
      const x = pose.referencePosition[3 * j + k];
      exact[3 * v + k] = x;
      emitted[3 * v + k] = x;
    }
  }
  return { referencePosition: exact, position: emitted };
}

type BristleBinding = Pick<ReturnType<typeof buildBorageReferencePortraitBristles>,
  "roots" | "bends" | "tips" | "faceIndices" | "barycentric">;

function faceFrame(a: Vec, b: Vec, c: Vec) {
  const ab = sub(b, a);
  const t = unit(ab), n = unit(cross(ab, sub(c, a)));
  return { t, n, s: cross(n, t) };
}

/** Transport one groomed root/bend/tip path (nine Float32 coordinates). The
 * root follows the original ordered face and barycentrics. The path rotates
 * in its exterior face frame without resampling or changing strand metadata. */
export function transportBorageReferenceSepalBristle(
  { index, position }: Pick<Portrait, "index" | "position">,
  staged: Float32Array,
  bristles: BristleBinding,
  strand: number,
) {
  const f = 3 * bristles.faceIndices[strand], j = 3 * strand;
  const a = index[f], b = index[f + 1], c = index[f + 2];
  const path = new Float32Array(9);
  const root = pointAt(bristles.roots, strand);
  const bend = pointAt(bristles.bends, strand), tip = pointAt(bristles.tips, strand);
  const oa = pointAt(position, a), ob = pointAt(position, b), oc = pointAt(position, c);
  const pa = pointAt(staged, a), pb = pointAt(staged, b), pc = pointAt(staged, c);
  if (pa.every((x, k) => Object.is(x, oa[k]) && Object.is(pb[k], ob[k]) && Object.is(pc[k], oc[k]))) {
    path.set(root);
    path.set(bend, 3);
    path.set(tip, 6);
    return path;
  }

  const before = faceFrame(oa, ob, oc), after = faceFrame(pa, pb, pc);
  const w = bristles.barycentric;
  for (let k = 0; k < 3; k++) path[k] = w[j] * pa[k] + w[j + 1] * pb[k] + w[j + 2] * pc[k];
  const transport = (p: Vec, out: number) => {
    const d = sub(p, root);
    const u = dot(d, before.t), v = dot(d, before.s), n = dot(d, before.n);
    for (let k = 0; k < 3; k++) path[out + k] = path[k] + u * after.t[k] + v * after.s[k] + n * after.n[k];
  };
  transport(bend, 3);
  transport(tip, 6);
  return path;
}
