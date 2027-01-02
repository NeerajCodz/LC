import { buildBorageThirdMatureAndroecium } from "../third-mature-androecium/index.mjs";
import { cross, sub, type Vec } from "../rooted-fork/path.mjs";
import {
  checkCapacity,
  checkPoint,
} from "../upper-cyme-original-variant/inlet.mjs";
import { admitFourthFloor, gyn, type FourthFloorInput } from "./floor.mjs";
import {
  basinNeck,
  neckStations,
  collar,
  crown,
  lobeCount,
  lobeOf,
  lobePitch,
  organCount,
  roofSections,
  shaftSections,
  stigma,
  stigmaSections,
  style,
  tip,
  type Sample,
} from "./shape.mjs";

const collarId = gyn + "/collar",
  styleId = gyn + "/style",
  stigmaId = gyn + "/stigma";
const lobeId = (i: number) => gyn + "/ovary/lobe/" + i;
const count = (n: number) => Array.from({ length: n }, (_, i) => i);
const norm = (x: Vec) => Math.hypot(x[0], x[1], x[2]);

export function buildBorageFourthMatureGynoecium() {
  return appendBorageFourthMatureGynoecium(buildBorageThirdMatureAndroecium());
}

/** Static fourth reproductive tissue only. Earlier plants and their
 * exact branches are preserved; animation and optics are not authored. */
export function appendBorageFourthMatureGynoecium<M extends FourthFloorInput>(
  before: M,
) {
  const mount = admitFourthFloor(before),
    dead = mount.center;
  const vertexIds = before.vertexIds.slice(),
    vertexOwners = before.vertexOwners.slice(),
    faceIds = before.faceIds.slice(),
    faceOwners = before.faceOwners.slice();
  const v0 = vertexIds.length,
    f0 = faceIds.length;
  const positions: Vec[] = [],
    triangles: number[] = [],
    seams = new Map<number, [number, number, number]>();
  const apex = mount.project(...tip);
  vertexIds[dead] = stigmaId + "/v/tip";
  vertexOwners[dead] = stigmaId;
  function read(i: number): Vec {
    if (i === dead) return apex;
    if (i >= v0) return positions[i - v0];
    return [
      before.referencePosition[3 * i],
      before.referencePosition[3 * i + 1],
      before.referencePosition[3 * i + 2],
    ];
  }
  function put(owner: string, key: string, p: Sample) {
    checkCapacity(vertexIds.length + 1);
    vertexOwners.push(owner);
    positions.push(mount.project(...p));
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    faceIds.push(owner + "/f/" + key);
    faceOwners.push(owner);
    triangles.push(a, b, c);
  }
  function ring(
    n: number,
    owner: (j: number) => string,
    label: string,
    at: (j: number) => Sample,
  ) {
    return count(n).map((j) => put(owner(j), label + "/" + j, at(j)));
  }
  function flat(h: number, r: number, n: number, phase: number, label: string) {
    return ring(
      n,
      () => collarId,
      label,
      (j) => {
        const q = phase + (j * 2 * Math.PI) / n;
        return [h, r * Math.cos(q), r * Math.sin(q)];
      },
    );
  }
  function quality(a: number, b: number, c: number) {
    const x = read(a),
      y = read(b),
      z = read(c),
      u = sub(y, x),
      v = sub(z, y),
      w = sub(z, x);
    const L = norm(u),
      M = norm(v),
      N = norm(w);
    return norm(cross(u, v)) / Math.max(L * M, M * N, L * N);
  }
  function pair(
    a: number[],
    b: number[],
    owner: (i: number) => string,
    label: string,
  ) {
    const al = a.length,
      bl = b.length;
    let i = 0,
      j = 0,
      k = 0;
    while (i < al || j < bl) {
      const x = a[i % al],
        y = a[(i + 1) % al],
        z = b[(j + 1) % bl],
        w = b[j % bl];
      if (al === bl) {
        const o = owner(i),
          key = label + "/" + i;
        if (
          Math.min(quality(x, y, z), quality(x, z, w)) >
          Math.min(quality(x, y, w), quality(y, z, w))
        ) {
          face(o, key + "/0", x, y, z);
          face(o, key + "/1", x, z, w);
        } else {
          face(o, key + "/0", x, y, w);
          face(o, key + "/1", y, z, w);
        }
        i++;
        j++;
      } else if (j === bl || (i < al && (i + 0.5) / al <= (j + 0.5) / bl)) {
        face(owner(i), label + "/" + k++, x, y, w);
        i++;
      } else {
        face(owner(i % al), label + "/" + k++, x, z, w);
        j++;
      }
    }
  }

  const footing = collar.map(([h, r, n, a], i) =>
    flat(h, r, n, a, "footing/" + i),
  );
  // This first girdle has matching stations, so consume exactly the old
  // fan slots with each directed front triangle, appending the back half.
  for (const [j, a] of mount.rim.entries()) {
    const k = (j + 1) % mount.rim.length,
      b = mount.rim[k];
    const v = footing[0][j],
      w = footing[0][k],
      slot = mount.slots[j];
    seams.set(slot, [a, b, v]);
    faceIds[slot] = collarId + "/f/seam/" + j;
    faceOwners[slot] = collarId;
    face(collarId, "seam-return/" + j, b, w, v);
  }
  for (let i = 1; i < footing.length; i++)
    pair(footing[i - 1], footing[i], () => collarId, "footing/" + i);

  let from = footing.at(-1)!;
  const shell = count(roofSections).map((i) => {
    const owner = (j: number) => lobeId(lobeOf(j));
    const next = ring(organCount, owner, "crown/" + i, (j) => crown(i, j));
    pair(from, next, owner, "crown/" + i);
    from = next;
    return next;
  });
  const lobes = count(lobeCount).map((i) => {
    const k = i * lobePitch,
      at = (j: number) =>
        shell.map((row) => row[(j + organCount) % organCount]);
    return {
      owner: lobeId(i),
      crest: at(k),
      saddles: [at(k - lobePitch / 2), at(k + lobePitch / 2)],
    };
  });
  const basin = neckStations.map((n, i) => {
    const next = ring(
      n,
      () => collarId,
      "gynobase/" + i,
      (j) => basinNeck(i, j, n),
    );
    pair(from, next, () => collarId, "gynobase/" + i);
    from = next;
    return next;
  });
  const bow = count(shaftSections).map((i) => {
    const n = i === 0 ? 24 : 16;
    const next = ring(
      n,
      () => styleId,
      "shaft/" + i,
      (j) => style(i, j, n),
    );
    pair(from, next, () => (i === 0 ? collarId : styleId), "shaft/" + i);
    from = next;
    return next;
  });
  const head = count(stigmaSections).map((i) => {
    const n = 16;
    const next = ring(
      n,
      () => stigmaId,
      "head/" + i,
      (j) => stigma(i, j, n),
    );
    pair(from, next, () => stigmaId, "head/" + i);
    from = next;
    return next;
  });
  for (const [j, a] of from.entries())
    face(stigmaId, "tip/" + j, dead, a, from[(j + 1) % from.length]);

  const index = new Uint16Array(before.index.length + triangles.length);
  index.set(before.index);
  index.set(triangles, 3 * f0);
  for (const [i, vertices] of seams) index.set(vertices, 3 * i);
  if (
    new Set(faceIds).size !== faceIds.length ||
    new Set(vertexIds).size !== vertexIds.length ||
    seams.size !== mount.rim.length ||
    index.length !== 3 * faceIds.length
  )
    throw new Error("invalid emitted fourth reproductive topology identities");
  const referencePosition = new Float64Array(3 * vertexIds.length);
  referencePosition.set(before.referencePosition);
  referencePosition.set(apex, 3 * dead);
  for (const [i, p] of positions.entries())
    referencePosition.set(p, 3 * (v0 + i));
  const position = new Float32Array(referencePosition);
  for (let i = 0; i < position.length; i++)
    checkPoint(referencePosition[i], position[i]);
  const { fourthPerianth, ...kept } = before;
  const { proofFloor, ...perianth } = fourthPerianth;
  if (proofFloor.center !== dead)
    throw new Error("fourth floor was reassigned before emission");
  return {
    ...kept,
    index,
    referencePosition,
    position,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    fourthPerianth: perianth,
    fourthGynoecium: {
      floorRim: mount.rim,
      collar: footing,
      lobes,
      basin,
      style: bow,
      stigma: { rings: head, tip: dead },
    },
  };
}
