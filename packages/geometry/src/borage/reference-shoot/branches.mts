import { path, type Vec } from "../rooted-fork/path.mjs";

export const upperRightCymeId = "upper-right";
export const crownLeftCymeId = "crown-left";
export type LateralId = "upper-left" | "middle-right" | "lower-left" | typeof upperRightCymeId | typeof crownLeftCymeId;
export type CymeId = "terminal" | LateralId;

export type CymeShape = {
  // Controls beyond the first section, which is placed by the actual weld.
  points: Vec[];
  landmark: number;
  startRadius: number;
  endRadius: number;
  taperBias: number;
};

type LateralShape = CymeShape & {
  id: LateralId;
  seatY: number;
  sector: number;
  halfHeight: number;
  halfAngle: number;
  rise: number;
  collarReach: number;
};

// One authored neutral pose. +Y is up, and +Z is toward the reference view.
// Heights/radii are fractions of the visible shoot height, not SI units.
const trunkControls: Vec[] = [
  [-0.004, 0, -0.012],
  [-0.013, 0.158, -0.006],
  [-0.003, 0.305, 0.004],
  [0.012, 0.460, -0.006],
  [0.007, 0.662, -0.017],
  [0.018, 0.855, -0.023],
];
export const trunkHeight = trunkControls[trunkControls.length - 1][1];
export const trunkPath = path(trunkControls, trunkControls.map((p) => p[1]));
export function trunkRadius(y: number) {
  return 0.01125 - 0.0046 * Math.pow(y / trunkHeight, 1.24);
}

export const terminalCyme: CymeShape = {
  points: [
    [0.029, 0.930, -0.014],
    [0.064, 0.995, 0.002],
    [0.105, 0.987, 0.023],
    [0.118, 0.960, 0.035],
    [0.102, 0.935, 0.041],
  ],
  landmark: 0,
  startRadius: trunkRadius(trunkHeight),
  endRadius: 0.0021,
  taperBias: -0.62,
};

// The photograph constrains spray heights, not the occluded insertion sites.
// Sectors are azimuth slots on the 24-sided trunk, starting at +X toward -Z.
export const lateralCymes: readonly LateralShape[] = [
  {
    id: "upper-left",
    seatY: 0.606,
    sector: 10,
    halfHeight: 0.009,
    halfAngle: 0.73,
    rise: 0.34,
    collarReach: 0.014,
    points: [
      [-0.070, 0.647, -0.056],
      [-0.153, 0.673, -0.086],
      [-0.244, 0.632, -0.071],
      [-0.283, 0.593, -0.043],
      [-0.271, 0.570, -0.025],
    ],
    landmark: 2,
    startRadius: 0.0057,
    endRadius: 0.00245,
    taperBias: 0.25,
  },
  {
    id: "middle-right",
    seatY: 0.405,
    sector: 21,
    halfHeight: 0.0082,
    halfAngle: 0.70,
    rise: 0.19,
    collarReach: 0.016,
    points: [
      [0.079, 0.439, 0.029],
      [0.164, 0.471, 0.078],
      [0.252, 0.452, 0.102],
      [0.300, 0.420, 0.084],
      [0.305, 0.393, 0.057],
      [0.286, 0.379, 0.037],
    ],
    landmark: 2,
    startRadius: 0.0064,
    endRadius: 0.0026,
    taperBias: 0.58,
  },
  {
    id: "lower-left",
    seatY: 0.195,
    sector: 14,
    halfHeight: 0.010,
    halfAngle: 0.76,
    rise: 0.43,
    collarReach: 0.013,
    points: [
      [-0.095, 0.242, 0.052],
      [-0.183, 0.266, 0.066],
      [-0.277, 0.241, 0.037],
      [-0.305, 0.202, 0.012],
      [-0.292, 0.175, 0.004],
    ],
    landmark: 2,
    startRadius: 0.0061,
    endRadius: 0.00225,
    taperBias: -0.12,
  },
  {
    id: upperRightCymeId,
    seatY: 0.716,
    sector: 2,
    halfHeight: 0.009,
    halfAngle: 0.73,
    rise: 0.78,
    collarReach: 0.014,
    points: [
      [0.052, 0.775, -0.045],
      [0.101, 0.826, -0.071],
      [0.147, 0.844, -0.092],
      [0.175, 0.829, -0.101],
      [0.176, 0.806, -0.089],
    ],
    landmark: 2,
    startRadius: 0.0054,
    endRadius: 0.00235,
    taperBias: 0.18,
  },
  {
    id: crownLeftCymeId,
    seatY: 0.780,
    sector: 13,
    halfHeight: 0.009,
    halfAngle: 0.73,
    rise: 0.42,
    collarReach: 0.014,
    points: [
      [-0.039, 0.803, 0.000],
      [-0.082, 0.818, 0.014],
      [-0.129, 0.815, 0.026],
      [-0.168, 0.800, 0.039],
      [-0.182, 0.775, 0.055],
      [-0.170, 0.744, 0.069],
      [-0.153, 0.730, 0.069],
    ],
    landmark: 1,
    startRadius: 0.0059,
    endRadius: 0.00215,
    taperBias: 0.16,
  },
];
