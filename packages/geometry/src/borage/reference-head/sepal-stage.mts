import { pointAt } from "../first-cyme-bract/contacts.mjs";
import type { buildBorageReferencePortraitBristles } from "../reference-shoot/portrait-bristles.mjs";
import type { buildBorageReferencePortrait } from "../reference-shoot/portrait.mjs";
import { add, cross, mul, sub, unit, type Vec } from "../rooted-fork/path.mjs";

type Portrait = ReturnType<typeof buildBorageReferencePortrait>;
type Pair = Readonly<{ inner: number; outer: number }>;
type Stage = "folded" | "intermediate" | "open";
type Pose = { vertices: Uint32Array; referencePosition: Float64Array };

const site = "apex-front-shoulder";
const mature = "borage-original/cluster/1";
// Sepal zero straddles phase zero on the shared 60-sector calyx outlet.
const outletSectors = [57, 58, 59, 0, 1, 2, 3];
const hingeRow = 2;
const tipDegrees = { folded: 78, intermediate: 39 };
const open: Pose = { vertices: new Uint32Array(0), referencePosition: new Float64Array(0) };
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function rotation(axis: Vec, radians: number) {
  const c = Math.cos(radians), s = Math.sin(radians);
  return (v: Vec) => add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
}

/** Detached local curl on the mounted mature sepal. The original inlet, the
 * indexed calyx shoulder, and the two short basal strips are not controls.
 * The other sepals, corolla and reproductive organs are not posed here. */
export function prepareBorageReferenceSepalStage(portrait: Portrait) {
  const head = portrait.heads.find((h) => h.id === site && h.stage === "mature");
  if (!head) throw new Error(`Missing mature Borage head at ${site}`);
  const owner = `${head.owner}/${mature}/sepal/0`;
  const calyx = `${head.owner}/${mature}/calyx`;
  const { index, faceOwners, vertexIds, referencePosition } = portrait;
  const faces: number[] = [];
  const pins = new Map<string, number>();
  for (let f = head.faceStart; f < head.faceStart + head.faceCount; f++) {
    if (faceOwners[f] !== owner) continue;
    faces.push(f);
    for (let j = 3 * f; j < 3 * f + 3; j++) pins.set(vertexIds[index[j]], index[j]);
  }
  function pair(inner: string, outer: string): Pair {
    const a = pins.get(inner), b = pins.get(outer);
    if (a === undefined || b === undefined) throw new Error(`Missing mounted Borage sepal pair: ${inner} / ${outer}`);
    return { inner: a, outer: b };
  }
  const rows: Pair[][] = [outletSectors.map((sector) =>
    pair(`${calyx}/v/outlet-inner/${sector}`, `${calyx}/v/outlet-outer/${sector}`))];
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

  function pose(stage: Stage): Pose {
    if (stage === "open") return open;
    // The bend angle starts with zero slope and grows toward the tip. Rotate
    // each original centerline chord inward (no shortening),
    // then rotate the whole row about that transported center. Both skins
    // receive the same rigid row transform, including their thickness vector.
    const tipAngle = tipDegrees[stage] * Math.PI / 180;
    const bend = (distance: number) => tipAngle * (distance / length) ** 2;
    const positions = new Float64Array(3 * vertices.length);
    let center = centers[hingeRow], distance = 0, offset = 0;
    for (const [i, { delta: chord, step }] of chords.entries()) {
      const r = hingeRow + 1 + i;
      center = add(center, rotation(transverse, bend(distance + step / 2))(chord));
      distance += step;
      const turn = rotation(transverse, bend(distance));
      for (let end = offset + 2 * rows[r].length; offset < end; offset++) {
        const delta = sub(pointAt(referencePosition, vertices[offset]), centers[r]);
        positions.set(add(center, turn(delta)), 3 * offset);
      }
    }
    return { vertices, referencePosition: positions };
  }

  return { head, owner, rows: rows as readonly (readonly Pair[])[], faces: faces as readonly number[], pose };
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
