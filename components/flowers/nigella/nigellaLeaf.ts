import { Float32BufferAttribute } from "three";
import type { Quality, Vec3 } from "@/lib/flowers/types";
import { createOrganicTube } from "@/lib/three/organicTube";
import { joinOrgans } from "@/lib/three/floralOrgans";

export const NIGELLA_LEAF_TILT = 0.96;

/** Slender upright herbaceous stem terminating cleanly at the tilted receptacle anchor. */
export function nigellaStemPoint(t: number, stemLength = 1.85): Vec3 {
  return [
    0.024 * Math.sin(t * Math.PI),
    -stemLength + (stemLength - 0.1) * t,
    0.01 * Math.sin(t * Math.PI),
  ];
}

/** Sealed 2-3-pinnatisect cauline leaf dissected into fine filiform segments. */
export function createNigellaLeaf(quality: Quality) {
  const segments = quality === "overview" || quality === "low" ? 5 : 10;
  const sides = quality === "overview" || quality === "low" ? 4 : 7;

  const tube = (
    points: Vec3[],
    radius: number,
    endRadius: number,
    flatten = 1,
  ) =>
    createOrganicTube({
      points,
      radius,
      endRadius,
      flatten,
      color: "#ffffff",
      segments,
      sides,
      grain: 0.03,
    });

  const parts = [
    tube(
      [
        [0, -0.012, -0.003],
        [0, 0.26, 0.016],
        [0, 0.56, 0.044],
      ],
      0.009,
      0.002,
    ),
  ];

  const pinnaNodes = [
    { t: 0.12, reach: 0.21, forks: 3 },
    { t: 0.26, reach: 0.2, forks: 3 },
    { t: 0.41, reach: 0.175, forks: 2 },
    { t: 0.56, reach: 0.14, forks: 2 },
    { t: 0.72, reach: 0.095, forks: 1 },
  ];

  for (const node of pinnaNodes) {
    const y0 = node.t * 0.56;
    const z0 = 0.044 * Math.pow(node.t, 1.35);
    for (const side of [-1, 1] as const) {
      const len = node.reach;
      const tipX = side * len;
      const tipY = y0 + len * 0.62;
      const tipZ = z0 + 0.022;
      parts.push(
        tube(
          [
            [0, y0, z0],
            [tipX * 0.52, (y0 + tipY) * 0.5, z0 + 0.014],
            [tipX, tipY, tipZ],
          ],
          0.0052,
          0.0014,
          0.65,
        ),
      );

      for (let f = 0; f < node.forks; f++) {
        const frac = (f + 1) / (node.forks + 1);
        const bx = tipX * frac;
        const by = y0 + (tipY - y0) * frac;
        const bz = z0 + 0.022 * frac;
        for (const branch of [-1, 1] as const) {
          const flen = 0.072 * (1 - 0.25 * frac);
          const fx = bx + side * flen * 0.68;
          const fy = by + (branch > 0 ? 0.92 : 0.35) * flen;
          const fz = bz + 0.008 + branch * 0.005;
          parts.push(
            tube(
              [
                [bx, by, bz],
                [(bx + fx) * 0.5, (by + fy) * 0.5, (bz + fz) * 0.5],
                [fx, fy, fz],
              ],
              0.0036,
              0.001,
              0.5,
            ),
          );
        }
      }
    }
  }

  const g = joinOrgans(parts);
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const side = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) side[i] = n.getZ(i) >= 0 ? 1 : -1;
  g.setAttribute("tissueSide", new Float32BufferAttribute(side, 1));
  g.setAttribute(
    "color",
    new Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3),
  );

  const folded = g.clone();
  const fp = folded.getAttribute("position");
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i);
    fp.setXYZ(
      i,
      x * 0.28,
      fp.getY(i) * 0.96,
      fp.getZ(i) + Math.abs(x) * 0.24,
    );
  }
  folded.computeVertexNormals();
  g.morphAttributes.position = [fp];
  g.morphAttributes.normal = [folded.getAttribute("normal")];
  folded.dispose();
  g.computeBoundingSphere();
  return g;
}

const NODE_SPECS = [
  { t: 0.2, angle: 0.65, scale: 1.04 },
  { t: 0.33, angle: 3.45, scale: 1.0 },
  { t: 0.46, angle: 5.65, scale: 0.92 },
  { t: 0.59, angle: 1.95, scale: 0.84 },
  { t: 0.71, angle: 4.35, scale: 0.76 },
  { t: 0.82, angle: 0.95, scale: 0.66 },
];

export const NIGELLA_FOLIAGE_NODES = NODE_SPECS.map(({ t, angle, scale }) => {
  const stemPoint = nigellaStemPoint(t);
  const offset: Vec3 = [
    stemPoint[0] - 0.025 * Math.sin(t * Math.PI),
    stemPoint[1] - (-1.85 + 1.85 * t),
    stemPoint[2],
  ];
  return { t, angle, scale, offset };
});
