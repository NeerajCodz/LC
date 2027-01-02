import type { extractBorageReferenceMatureHead } from "./mature.mjs";

const corolla = "borage-original/cluster/1/corolla";
const lobeCount = 5;
const lastRow = 18;
const centerColumn = 2;
const sideColumns = [0, 1, 3, 4];
const taperStart = 0.6;

type Offset = readonly [x: number, z: number];

// Stable style variation, independent of site or triangle array order.
function contourSeed(id: string) {
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  return (seed ^ (seed << 5)) >>> 0;
}

/** Prepare a local, reference-only contour without editing the donor. The
 * source blade has two five-column skins on the same phase rays. They share
 * the tube at the root and are closed by indexed left, right and tip walls.
 * Move the two pins of each distal pair by the same transverse displacement:
 * no change to their separation, radial reach, axial ridge, or connectivity.
 */
export function prepareBorageReferencePointedContour({ referencePosition: p, vertexIds, vertexOwners }:
  ReturnType<typeof extractBorageReferenceMatureHead>) {
  const byId = new Map<string, number>();
  for (const [v, id] of vertexIds.entries()) if (id.startsWith(`${corolla}/`)) byId.set(id, v);

  function pin(owner: string, path: string) {
    const id = `${owner}/v/${path}`;
    const v = byId.get(id);
    if (v === undefined || vertexOwners[v] !== owner) throw new Error(`Missing pointed Borage donor pin: ${id}`);
    return 3 * v;
  }

  const blades = Array.from({ length: lobeCount }, (_, lobe) => {
    const owner = `${corolla}/petal/${lobe}`;
    const tip = pin(owner, `inner/${lastRow}/${centerColumn}`);
    const root = pin(`${corolla}/tube`, `inner/7/${12 * lobe + 6}`);
    const end = Math.hypot(p[tip], p[tip + 2]);
    const rx = p[tip] / end, rz = p[tip + 2] / end;
    const start = p[root] * rx + p[root + 2] * rz;
    const length = end - start;
    const rows = [];
    for (let row = 0; row <= lastRow; row++) {
      const t = pin(owner, `inner/${row}/${centerColumn}`);
      const station = (p[t] * rx + p[t + 2] * rz - start) / length;
      if (station <= taperStart) continue;
      const u = Math.min(1, (station - taperStart) / (1 - taperStart));
      const b = pin(owner, `outer/${row}/${centerColumn}`);
      const cx = (p[t] + p[b]) / 2, cz = (p[t + 2] + p[b + 2]) / 2;
      const pairs = sideColumns.map((col) => {
        const top = pin(owner, `inner/${row}/${col}`), back = pin(owner, `outer/${row}/${col}`);
        const x = (p[top] + p[back]) / 2 - cx, z = (p[top + 2] + p[back + 2]) / 2 - cz;
        const across = -x * rz + z * rx;
        return { top: top / 3, back: back / 3, side: Math.sign(across), x: -rz * across, z: rx * across };
      });
      rows.push({ u, pairs });
    }
    return rows;
  });

  return (siteId: string) => {
    const offsets = new Map<number, Offset>();
    for (const [lobe, rows] of blades.entries()) {
      const seed = contourSeed(`${siteId}/${lobe}`);
      // Shape only: vary the remaining tip width, shoulder and slight
      // left/right asymmetry without assigning botanical measurements.
      const squeeze = 0.79 + 0.10 * (seed >>> 24) / 255;
      const shoulder = 0.8 * ((seed >>> 16 & 255) / 255 - 0.5);
      const bias = 0.055 * ((seed >>> 8 & 255) / 255 - 0.5);
      for (const { u, pairs } of rows) {
        // Zero initial slope at the splice into unchanged skin. At the tip
        // leave a finite cross section rather than welding a zipper to a point.
        const ease = u * u * (3 - 2 * u + shoulder * (1 - u) ** 2);
        for (const { top, back, side, x, z } of pairs) {
          const s = -(squeeze + side * bias) * ease;
          const offset: Offset = [s * x, s * z];
          offsets.set(top, offset);
          offsets.set(back, offset);
        }
      }
    }
    return offsets;
  };
}
