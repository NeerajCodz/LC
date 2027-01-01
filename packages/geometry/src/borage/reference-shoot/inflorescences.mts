import { crownLeftCymeId, upperRightCymeId } from "./branches.mjs";
import type { BorageReferencePedicelSite } from "./pedicels.mjs";

const budInletRadius = 0.0036; // The unscaled 0.052H young head.
// The mature donor's inlet radius divided by its representative star span.
const matureInletRadius = (span: number) => span * (0.0085 / 0.07474);

// In authored shoot-height units, these two visible hanging buds read short
// at about 0.052H. Favor the low end of the photo estimate (about 0.059H):
// projection and occlusion make this a portrait adjustment, not a botanical
// dimension. It affects donor length only, not the inlet radius or stalk.
export const referenceBudLongitudinalScales: ReadonlyMap<string, number> = new Map([
  ["middle-right-under-arc", 1.14],
  ["lower-left-rear-drop", 1.14],
]);

// H-normalized portrait, +Y up and +Z toward the viewer. Seats run along the
// existing section centers; outward selects the face of the parent to open.
// Each last control is the actual head inlet; axis points into the head.
// Radius sizes the head weld, not the slender exposed pedicel.
export const referencePedicels: readonly BorageReferencePedicelSite[] = [
  // The elevated arc carries two opposite-facing stars and a turned outer star.
  {
    id: "apex-front-shoulder", cymeId: "terminal", stage: "mature", station: 0.17,
    outward: [0.70, -0.22, 0.81],
    controls: [[0.045, 0.900, 0.002], [0.080, 0.904, 0.047]],
    axis: [0.25, -0.26, 0.92], radius: matureInletRadius(0.088),
  },
  {
    id: "apex-inner-left", cymeId: "terminal", stage: "bud", station: 0.34,
    outward: [-0.64, 0.12, 0.79],
    controls: [[0.009, 0.951, 0.001], [-0.002, 0.938, 0.002]],
    axis: [-0.12, -0.97, 0.19], radius: budInletRadius,
  },
  {
    id: "apex-raised-back", cymeId: "terminal", stage: "mature", station: 0.44,
    outward: [-0.83, 0.31, -0.47],
    controls: [[0.017, 0.982, -0.022], [-0.017, 0.965, -0.042]],
    axis: [-0.34, 0.19, -0.92], radius: matureInletRadius(0.079),
  },
  {
    id: "apex-overhook", cymeId: "terminal", stage: "bud", station: 0.57,
    outward: [0.05, 0.00, -1.00],
    controls: [[0.073, 0.997, -0.022], [0.096, 0.961, -0.041]],
    axis: [0.18, -0.96, -0.15], radius: budInletRadius,
  },
  {
    id: "apex-outer-right", cymeId: "terminal", stage: "mature", station: 0.70,
    outward: [0.42, -0.17, -0.91],
    controls: [[0.106, 0.988, -0.011], [0.154, 0.956, -0.025]],
    axis: [0.50, -0.25, -0.83], radius: matureInletRadius(0.075),
  },
  {
    id: "apex-right-return", cymeId: "terminal", stage: "bud", station: 0.81,
    outward: [0.94, 0.55, 0.20],
    controls: [[0.137, 0.989, 0.033], [0.172, 0.957, 0.058]],
    axis: [0.30, -0.94, 0.15], radius: budInletRadius,
  },
  {
    id: "apex-near-tip", cymeId: "terminal", stage: "bud", station: 0.92,
    outward: [-0.58, 0.08, 0.88],
    controls: [[0.102, 0.963, 0.062], [0.058, 0.931, 0.098]],
    axis: [-0.25, -0.93, 0.23], radius: budInletRadius,
  },

  // The upper-left spray stays deep, with a raised rear star between nearer ones.
  {
    id: "upper-left-inner", cymeId: "upper-left", stage: "mature", station: 0.17,
    outward: [0.24, -0.22, 1.00],
    controls: [[-0.069, 0.644, -0.023], [-0.050, 0.630, 0.005]],
    axis: [0.31, -0.10, 0.95], radius: matureInletRadius(0.082),
  },
  {
    id: "upper-left-rear-drop", cymeId: "upper-left", stage: "bud", station: 0.29,
    outward: [0.15, -0.44, -1.00],
    controls: [[-0.089, 0.645, -0.098], [-0.098, 0.625, -0.116]],
    axis: [-0.15, -0.95, -0.26], radius: budInletRadius,
  },
  {
    id: "upper-left-rise", cymeId: "upper-left", stage: "mature", station: 0.41,
    outward: [0.00, -0.12, -1.00],
    controls: [[-0.126, 0.669, -0.107], [-0.134, 0.679, -0.134]],
    axis: [-0.07, 0.34, -0.94], radius: matureInletRadius(0.090),
  },
  {
    id: "upper-left-front-drop", cymeId: "upper-left", stage: "bud", station: 0.54,
    outward: [0.00, -0.27, 1.00],
    controls: [[-0.178, 0.660, -0.058], [-0.170, 0.632, -0.012]],
    axis: [0.08, -0.93, 0.35], radius: budInletRadius,
  },
  {
    id: "upper-left-behind-curl", cymeId: "upper-left", stage: "bud", station: 0.65,
    outward: [0.08, 0.22, -1.00],
    controls: [[-0.219, 0.658, -0.107], [-0.231, 0.626, -0.124]],
    axis: [-0.18, -0.96, -0.22], radius: budInletRadius,
  },
  {
    id: "upper-left-outer", cymeId: "upper-left", stage: "mature", station: 0.79,
    outward: [-0.25, 0.70, 0.91],
    controls: [[-0.260, 0.644, -0.043], [-0.278, 0.614, -0.010]],
    axis: [-0.30, -0.45, 0.84], radius: matureInletRadius(0.085),
  },
  {
    id: "upper-left-splayed-tip", cymeId: "upper-left", stage: "bud", station: 0.92,
    outward: [-0.85, -0.04, 0.55],
    controls: [[-0.307, 0.590, -0.029], [-0.316, 0.563, -0.019]],
    axis: [-0.27, -0.93, 0.25], radius: budInletRadius,
  },

  // This forward spray carries the three open faces up and out to the right.
  {
    id: "middle-right-inner", cymeId: "middle-right", stage: "mature", station: 0.17,
    outward: [-0.42, -0.12, 1.00],
    controls: [[0.073, 0.438, 0.056], [0.064, 0.424, 0.077]],
    axis: [-0.29, -0.10, 0.95], radius: matureInletRadius(0.076),
  },
  {
    id: "middle-right-rear-drop", cymeId: "middle-right", stage: "bud", station: 0.29,
    outward: [0.57, -0.12, -0.84],
    controls: [[0.135, 0.455, 0.030], [0.150, 0.430, 0.012]],
    axis: [0.23, -0.95, -0.19], radius: budInletRadius,
  },
  {
    id: "middle-right-raised-front", cymeId: "middle-right", stage: "mature", station: 0.41,
    outward: [-0.50, 0.38, 1.00],
    controls: [[0.147, 0.482, 0.107], [0.165, 0.486, 0.127]],
    axis: [0.47, 0.18, 0.86], radius: matureInletRadius(0.088),
  },
  {
    id: "middle-right-under-arc", cymeId: "middle-right", stage: "bud", station: 0.54,
    outward: [0.30, -0.54, -1.00],
    controls: [[0.211, 0.455, 0.072], [0.222, 0.433, 0.050]],
    axis: [0.14, -0.95, -0.27], radius: budInletRadius,
  },
  {
    id: "middle-right-outer", cymeId: "middle-right", stage: "mature", station: 0.71,
    outward: [0.46, 0.93, 0.45],
    controls: [[0.277, 0.472, 0.114], [0.313, 0.457, 0.129]],
    axis: [0.60, -0.31, 0.74], radius: matureInletRadius(0.091),
  },
  {
    id: "middle-right-front-drop", cymeId: "middle-right", stage: "bud", station: 0.80,
    outward: [0.40, -0.38, 0.92],
    controls: [[0.306, 0.417, 0.113], [0.329, 0.389, 0.139]],
    axis: [0.19, -0.94, 0.28], radius: budInletRadius,
  },
  {
    id: "middle-right-return-tip", cymeId: "middle-right", stage: "bud", station: 0.92,
    outward: [0.36, 0.56, -0.72],
    controls: [[0.315, 0.406, 0.039], [0.324, 0.371, 0.010]],
    axis: [-0.05, -0.99, -0.13], radius: budInletRadius,
  },

  // A lower, shorter spray with an exposed forward star and deeper outer face.
  {
    id: "lower-left-front-shoulder", cymeId: "lower-left", stage: "mature", station: 0.19,
    outward: [-0.08, -0.61, 1.00],
    controls: [[-0.077, 0.218, 0.068], [-0.091, 0.206, 0.092]],
    axis: [-0.29, -0.16, 0.94], radius: matureInletRadius(0.083),
  },
  {
    id: "lower-left-rear-drop", cymeId: "lower-left", stage: "bud", station: 0.33,
    outward: [0.01, -0.55, -1.00],
    controls: [[-0.136, 0.243, 0.038], [-0.146, 0.218, 0.015]],
    axis: [-0.09, -0.95, -0.28], radius: budInletRadius,
  },
  {
    id: "lower-left-forward-drop", cymeId: "lower-left", stage: "bud", station: 0.47,
    outward: [-0.02, -0.42, 1.00],
    controls: [[-0.179, 0.256, 0.094], [-0.195, 0.238, 0.118]],
    axis: [-0.26, -0.94, 0.22], radius: budInletRadius,
  },
  {
    id: "lower-left-rear-outer", cymeId: "lower-left", stage: "mature", station: 0.60,
    outward: [0.00, 0.67, -1.00],
    controls: [[-0.218, 0.278, 0.032], [-0.249, 0.266, 0.003]],
    axis: [-0.38, -0.13, -0.91], radius: matureInletRadius(0.077),
  },
  {
    id: "lower-left-fringing-drop", cymeId: "lower-left", stage: "bud", station: 0.72,
    outward: [-0.52, -0.26, 1.00],
    controls: [[-0.276, 0.242, 0.069], [-0.305, 0.219, 0.087]],
    axis: [-0.32, -0.94, 0.12], radius: budInletRadius,
  },
  {
    id: "lower-left-low-tip", cymeId: "lower-left", stage: "bud", station: 0.89,
    outward: [-0.59, 0.45, -0.69],
    controls: [[-0.321, 0.224, -0.004], [-0.328, 0.194, -0.024]],
    axis: [-0.10, -0.97, -0.22], radius: budInletRadius,
  },

  // This shorter rear arch fills the gap below the terminal hook. The two
  // faces turn forward while the pendant buds alternate in depth.
  {
    id: `${upperRightCymeId}-inner-star`, cymeId: upperRightCymeId, stage: "mature", station: 0.17,
    outward: [0.00, -0.13, 1.00],
    controls: [[0.070, 0.758, -0.007]],
    axis: [0.25, -0.30, 0.92], radius: matureInletRadius(0.083),
  },
  {
    id: `${upperRightCymeId}-rear-drop`, cymeId: upperRightCymeId, stage: "bud", station: 0.30,
    outward: [-0.38, 0.05, -1.00],
    controls: [[0.062, 0.792, -0.075], [0.067, 0.771, -0.085]],
    axis: [0.17, -0.95, -0.26], radius: budInletRadius,
  },
  {
    id: `${upperRightCymeId}-front-drop`, cymeId: upperRightCymeId, stage: "bud", station: 0.43,
    outward: [0.27, -0.34, 1.00],
    controls: [[0.106, 0.817, -0.038], [0.114, 0.790, -0.029]],
    axis: [0.10, -0.97, 0.23], radius: budInletRadius,
  },
  {
    id: `${upperRightCymeId}-under-arc`, cymeId: upperRightCymeId, stage: "bud", station: 0.56,
    outward: [0.16, -0.34, -1.00],
    controls: [[0.123, 0.835, -0.102], [0.138, 0.806, -0.127]],
    axis: [0.18, -0.94, -0.28], radius: budInletRadius,
  },
  {
    id: `${upperRightCymeId}-outer-star`, cymeId: upperRightCymeId, stage: "mature", station: 0.79,
    outward: [0.37, 0.34, 1.00],
    controls: [[0.173, 0.852, -0.072], [0.186, 0.844, -0.039]],
    axis: [0.24, -0.19, 0.95], radius: matureInletRadius(0.087),
  },
  {
    id: `${upperRightCymeId}-return-tip`, cymeId: upperRightCymeId, stage: "bud", station: 0.91,
    outward: [0.68, -0.08, -0.68],
    controls: [[0.197, 0.821, -0.106], [0.208, 0.800, -0.088]],
    axis: [0.26, -0.96, 0.13], radius: budInletRadius,
  },

  // The left-forward crown arch leaves its crest exposed above three
  // staggered stars.
  {
    id: `${crownLeftCymeId}-inner-star`, cymeId: crownLeftCymeId, stage: "mature", station: 0.17,
    outward: [-0.23, -0.60, 0.77],
    controls: [[-0.052, 0.777, 0.035], [-0.066, 0.751, 0.061]],
    axis: [0.03, -0.32, 0.95], radius: matureInletRadius(0.080),
  },
  {
    id: `${crownLeftCymeId}-middle-star`, cymeId: crownLeftCymeId, stage: "mature", station: 0.51,
    outward: [-0.10, -0.38, 0.92],
    controls: [[-0.127, 0.799, 0.083], [-0.127, 0.776, 0.105]],
    axis: [0.29, -0.13, 0.95], radius: matureInletRadius(0.087),
  },
  {
    id: `${crownLeftCymeId}-outer-star`, cymeId: crownLeftCymeId, stage: "mature", station: 0.73,
    outward: [-0.59, 0.35, 0.72],
    controls: [[-0.196, 0.777, 0.086], [-0.212, 0.736, 0.102]],
    axis: [-0.28, -0.36, 0.89], radius: matureInletRadius(0.083),
  },
];
