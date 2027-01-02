import { buildBorageMatureOriginalCorolla } from "../mature-original-corolla/index.mjs";
import { openFilamentSlots } from "./transplant.mjs";

const ns = "borage-original/cluster/1/androecium/stamen/";

// Authored center radius, height, transverse half-width and meridional
// half-depth. The anthers lean towards the style but never join each other.
const filament = [
  [0.769, 1.116, 0.066, 0.065, 6],
  [0.726, 1.156, 0.044, 0.051, 6],
  [0.699, 1.199, 0.039, 0.044, 12],
  [0.672, 1.245, 0.036, 0.042, 12],
  [0.644, 1.296, 0.037, 0.044, 12],
  [0.623, 1.343, 0.041, 0.046, 12],
];
const anther = [
  [0.606, 1.386, 0.052, 0.062, 12],
  [0.568, 1.455, 0.067, 0.074, 12],
  [0.535, 1.533, 0.077, 0.077, 12],
  [0.493, 1.62, 0.084, 0.079, 12],
  [0.447, 1.72, 0.084, 0.076, 12],
  [0.401, 1.82, 0.076, 0.069, 12],
  [0.355, 1.92, 0.065, 0.057, 12],
  [0.316, 2.01, 0.053, 0.046, 12],
  [0.288, 2.09, 0.04, 0.035, 12],
  [0.269, 2.15, 0.027, 0.026, 12],
  [0.253, 2.19, 0.017, 0.018, 12],
];

/**
 * Original, static first-mature androecium. Five epipetalous filaments
 * rise out of separate indexed wall apertures into connivent but separate
 * anthers. No representation of pollen, dehiscence or measured anatomy.
 */
export function buildBorageMatureAndroecium() {
  const prior = buildBorageMatureOriginalCorolla();
  const base = openFilamentSlots(prior);
  const { xyz, faceIds, faceOwners } = base;
  const vertexIds = [...prior.vertexIds],
    vertexOwners = [...prior.vertexOwners];
  const positions: number[] = [],
    indices: number[] = [];
  const original = vertexIds.length;
  function vertex(owner: string, key: string, h: number, r: number, a: number) {
    vertexOwners.push(owner);
    positions.push(...xyz(h, r, a));
    return vertexIds.push(owner + "/v/" + key) - 1;
  }
  function face(owner: string, key: string, a: number, b: number, c: number) {
    faceOwners.push(owner);
    indices.push(a, b, c);
    faceIds.push(owner + "/f/" + key);
  }
  const component = (i: number, k: number) =>
    i < original
      ? prior.referencePosition[3 * i + k]
      : positions[3 * (i - original) + k];
  function d2(a: number, b: number) {
    return [0, 1, 2].reduce(
      (d, k) => d + (component(a, k) - component(b, k)) ** 2,
      0,
    );
  }
  function band(owner: string, key: string, a: number[], b: number[]) {
    let f = 0;
    const out = (x: number, y: number, z: number) =>
      face(owner, key + "/" + f++, x, y, z);
    const m = a.length,
      n = b.length,
      A = (k: number) => a[k % m],
      B = (k: number) => b[k % n];
    if (m === n) {
      for (let i = 0; i < m; i++) {
        if (d2(A(i), B(i + 1)) <= d2(A(i + 1), B(i))) {
          out(A(i), A(i + 1), B(i + 1));
          out(A(i), B(i + 1), B(i));
        } else {
          out(A(i), A(i + 1), B(i));
          out(A(i + 1), B(i + 1), B(i));
        }
      }
      return;
    }
    let i = 0,
      j = 0;
    while (i < m || j < n) {
      if (j === n || (i < m && (i + 1) * n <= (j + 1) * m)) {
        out(A(i), A(i + 1), B(j));
        i++;
      } else {
        out(A(i), B(j + 1), B(j));
        j++;
      }
    }
  }

  const rows = [...filament, ...anther];
  const tip: [number, number] = [0.244, 2.212];
  const stamens = base.slots.map((rim, k) => {
    const theta = (2 * Math.PI * k) / base.slots.length;
    const filamentOwner = ns + k + "/filament",
      antherOwner = ns + k + "/anther";
    let prev = rim;
    const measured = rows.map(([r, h, w, d, count], i) => {
      const owner = i < filament.length ? filamentOwner : antherOwner;
      const before = i === 0 ? [0.8255, 1.1175] : rows[i - 1],
        after = i === rows.length - 1 ? tip : rows[i + 1];
      const dr = after[0] - before[0],
        dh = after[1] - before[1],
        l = Math.hypot(dr, dh);
      // The phase follows the original clockwise rectangle in the local
      // tangent/height chart. The ellipse is normal to the bent centerline.
      const next = Array.from({ length: count }, (_, j) => {
        const t = (2 * Math.PI * j) / count;
        const tangent = -Math.sin(t) * w,
          across = -Math.cos(t) * d;
        const rr = r + (across * dh) / l,
          hh = h - (across * dr) / l;
        return vertex(
          owner,
          "section/" + i + "/" + j,
          hh,
          Math.hypot(rr, tangent),
          theta + Math.atan2(tangent, rr),
        );
      });
      band(owner, "section/" + i, prev, next);
      prev = next;
      return next;
    });
    const apex = vertex(antherOwner, "apex", tip[1], tip[0], theta);
    for (const [j, i] of prev.entries())
      face(antherOwner, "apex/" + j, apex, i, prev[(j + 1) % prev.length]);
    return {
      rim,
      filamentOwner,
      antherOwner,
      filament: measured.slice(0, filament.length),
      anther: measured.slice(filament.length),
      apex,
    };
  });

  if (vertexIds.length > 65536)
    throw new RangeError("Borage androecium exceeds Uint16");
  const referencePosition = new Float64Array(
    prior.referencePosition.length + positions.length,
  );
  const position = new Float32Array(referencePosition.length);
  referencePosition.set(prior.referencePosition);
  referencePosition.set(positions, prior.referencePosition.length);
  position.set(prior.position);
  position.set(positions, prior.position.length);
  const index = new Uint16Array(base.index.length + indices.length);
  index.set(base.index);
  index.set(indices, base.index.length);
  return {
    ...prior,
    referencePosition,
    position,
    index,
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    androecium: { stamens },
  };
}
