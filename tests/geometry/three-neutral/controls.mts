import { buildOrganicTube } from "../../../packages/geometry/src/organic-tube/index.mjs";
import { sampleParametricShell } from "../../../packages/geometry/src/parametric-shell/index.mjs";
import {
  samplePetal,
  type PetalProfile,
} from "../../../packages/geometry/src/sealed-petal/index.mjs";

export const axial = () =>
  buildOrganicTube({
    organId: "test-axial",
    points: [
      [0, 0, -0],
      [0, 1.4, -0],
    ],
    segments: 3,
    sides: 11,
    radius: 0.13,
    endRadius: 0.1,
    color: "#48168C",
    tipColor: "#195E28",
  });

export const bent = () =>
  buildOrganicTube({
    organId: "test-bent-roll",
    points: [
      [0, 0, 0],
      [0.19, 0.48, 0.11],
      [0.25, 0.95, 0.32],
    ],
    segments: 13,
    sides: 11,
    radius: 0.11,
    endRadius: 0.073,
    flatten: 0.64,
    sectionRoll: 0.73,
    grain: 0.02,
    color: "#642C07",
    tipColor: "#214508",
  });

export const wide = () =>
  buildOrganicTube({
    organId: "test-wide-index",
    points: [
      [0, 0, 0],
      [0, 1.4, 0],
    ],
    segments: 433,
    sides: 151,
    radius: 0.13,
    endRadius: 0.11,
  });

export const strip = () =>
  sampleParametricShell("test-strip", {
    columns: 8,
    rows: 12,
    thickness: 0.05,
    sample: (u, v, open) => [
      (u - 0.5) * (0.5 + 0.35 * v) * (0.83 + 0.17 * open),
      0.4 + 1.12 * v,
      (1 - open) * 0.21 * v ** 2 + (u - 0.5) ** 2 * (0.1 + 0.05 * v),
    ],
  });

export const cuff = () =>
  sampleParametricShell("test-lobed-cuff", {
    columns: 22,
    rows: 14,
    periodic: true,
    thickness: 0.04,
    sample(u, v, open) {
      const a = 2 * Math.PI * u,
        r =
          (0.35 + 0.05 * Math.cos(3 * a + 0.2 * v)) *
          (1 + (0.17 * open - 0.12) * v);
      return [
        r * Math.cos(a),
        0.12 + 1.1 * v + 0.04 * (1 - open) * v * Math.cos(a),
        -r * Math.sin(a),
      ];
    },
  });

function seededCup(wrapped: boolean, seed: number) {
  const profile: PetalProfile = {
    profileId: wrapped ? "wrapped-control" : "spread-control",
    width: wrapped ? 0.9 : 0.52,
    length: 1.38,
    thickness: 0.074,
    marginTeeth: 0,
    prepare(s) {
      const ripple = 0.018 + (s & 31) / 1800;
      return (u, v) => {
        const x = u - 0.5,
          taper = 0.68 + 0.31 * Math.sin(Math.PI * v),
          a = x * (wrapped ? 2.9 : 0.9),
          r = 0.37 * taper;
        return {
          open: [
            x * profile.width * taper,
            0.23 + profile.length * v,
            ripple * x * x + 0.04 * v * u,
          ],
          folded: [
            r * Math.sin(a),
            0.23 + (1.08 + ripple) * v,
            r * (1 - Math.cos(a)) + (0.13 + ripple) * v ** 2,
          ],
          color: [0.17 + 0.24 * u, 0.23 * v, 0.31 + ripple],
        };
      };
    },
  };
  return samplePetal(
    {
      meshId: wrapped ? "test-wrapped" : "test-spread",
      organId: "test-seeded-petal",
      materialId: "test-color-sidecar",
      quality: wrapped ? "medium" : "low",
      seed,
    },
    profile,
  );
}

export const spread = () => seededCup(false, 57);
export const wrapped = () => seededCup(true, 170);
