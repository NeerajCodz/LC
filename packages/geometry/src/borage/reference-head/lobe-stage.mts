import { pointAt } from "../first-cyme-bract/contacts.mjs";
import type { buildBorageReferencePortrait } from "../reference-shoot/portrait.mjs";
import { add, cross, mul, reject, sub, unit, type Vec } from "../rooted-fork/path.mjs";
import { assembleBorageReferenceSepalStage } from "./sepal-stage.mjs";

type Portrait = ReturnType<typeof buildBorageReferencePortrait>;
type Pair = Readonly<{ inner: number; outer: number }>;
type Stage = "open" | "intermediate" | "folded";
type Pose = { vertices: Uint32Array; referencePosition: Float64Array };

const site = "apex-front-shoulder";
const corolla = "borage-original/cluster/1/corolla";
const outletPhase = 6; // Lobe zero's center column at the shared tube outlet.
const centerColumn = 2;
const columnCount = 5;
const bladeRows = 19;
const hingeRow = 1;
const open: Pose = { vertices: new Uint32Array(0), referencePosition: new Float64Array(0) };
const ease = (u: number) => u * u * (3 - 2 * u);

function rotation(axis: Vec, radians: number) {
  const c = Math.cos(radians), s = Math.sin(radians);
  return (v: Vec) => {
    const axial = axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2];
    return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, axial * (1 - c)));
  };
}

/** Three detached samples for lobe zero on one mounted pointed head. The
 * actual outlet (including both faucal seam edges) and first blade row are
 * fixed. "Folded" is a local inward curl, not whole-flower closure or a sweep. */
export function prepareBorageReferenceLobeStage(portrait: Portrait) {
  const head = portrait.heads.find((h) => h.id === site && h.stage === "mature" && h.contour === "pointed");
  if (!head) throw new Error(`Missing mounted pointed Borage head at ${site}`);

  const prefix = `${head.owner}/${corolla}`;
  const owner = `${prefix}/petal/0`, tube = `${prefix}/tube`;
  const { faceOwners, index, vertexIds, referencePosition } = portrait;
  const faces: number[] = [], pins = new Map<string, number>();
  for (let f = head.faceStart, end = f + head.faceCount; f < end; f++) {
    if (faceOwners[f] !== owner) continue;
    faces.push(f);
    for (let j = 3 * f; j < 3 * f + 3; j++) pins.set(vertexIds[index[j]], index[j]);
  }

  function pair(inner: string, outer: string): Pair {
    const a = pins.get(inner), b = pins.get(outer);
    if (a === undefined || b === undefined) throw new Error(`Missing mounted Borage lobe pair: ${inner} / ${outer}`);
    return { inner: a, outer: b };
  }

  const rows: readonly (readonly Pair[])[] = Array.from({ length: bladeRows + 1 }, (_, r) =>
    Array.from({ length: columnCount }, (_, c) => {
      if (r > 0) return pair(`${owner}/v/inner/${r - 1}/${c}`, `${owner}/v/outer/${r - 1}/${c}`);
      const k = outletPhase + c - centerColumn;
      return pair(`${tube}/v/inner/7/${k}`, `${tube}/v/outer/4/${k}`);
    }),
  );
  if (pins.size !== 2 * rows.length * columnCount) throw new Error(`Unexpected paired Borage lobe chart: ${owner}`);

  const centers = rows.map((row) => {
    const { inner, outer } = row[centerColumn];
    return mul(add(pointAt(referencePosition, inner), pointAt(referencePosition, outer)), 0.5);
  });
  const radial = unit(reject(sub(centers[0], head.mount.center), head.mount.axis));
  const transverse = unit(cross(radial, head.mount.axis));
  const chords: { delta: Vec; station: number }[] = [];
  const vertices = new Uint32Array(2 * (bladeRows - hingeRow) * columnCount);
  let arc = 0, j = 0;
  for (let r = hingeRow + 1; r < rows.length; r++) {
    const delta = sub(centers[r], centers[r - 1]);
    arc += Math.hypot(...delta);
    chords.push({ delta, station: arc });
    for (const { inner, outer } of rows[r]) {
      vertices[j++] = inner;
      vertices[j++] = outer;
    }
  }

  function pose(stage: Stage): Pose {
    if (stage === "open") return open;
    let degrees: number;
    if (stage === "intermediate") degrees = 70;
    else if (stage === "folded") degrees = 140;
    else throw new RangeError(`Unknown Borage lobe stage: ${stage}`);

    // Turn the original centerline chords at their mid-stations, then
    // rotate each entire row at its station so the two skins stay paired.
    const angle = degrees * Math.PI / 180;
    const position = new Float64Array(3 * vertices.length);
    let center = centers[hingeRow], previous = 0, offset = 0;
    for (const [i, { delta, station }] of chords.entries()) {
      const r = hingeRow + 1 + i;
      const halfBend = ease((station + previous) / (2 * arc));
      center = add(center, rotation(transverse, angle * halfBend)(delta));
      const turn = rotation(transverse, angle * ease(station / arc));
      previous = station;
      for (let end = offset + 2 * columnCount; offset < end; offset++) {
        const local = sub(pointAt(referencePosition, vertices[offset]), centers[r]);
        position.set(add(center, turn(local)), 3 * offset);
      }
    }
    return { vertices, referencePosition: position };
  }

  return { head, owner, rows, faces: faces as readonly number[], pose };
}

/** Materialize coordinates only; the mounted portrait still owns all topology
 * and bindings. The empty open sample keeps both original stream identities. */
export function assembleBorageReferenceLobeStage(portrait: Pick<Portrait, "referencePosition" | "position">, pose: Pose) {
  return assembleBorageReferenceSepalStage(portrait, pose);
}
