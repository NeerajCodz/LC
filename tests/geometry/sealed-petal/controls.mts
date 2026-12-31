import type {
  PetalJob,
  PetalProfile,
} from "../../../packages/geometry/src/sealed-petal/index.mjs";

export const job: PetalJob = {
  meshId: "study.panel",
  organId: "study.blade",
  materialId: "study.matte",
  seed: 71,
  quality: "low",
};

// An independent, reproducible profile: a shallow leaf of a twisted ruled
// surface rolls towards its centerline. No V1 code or renderer in this fixture.
export const scroll: PetalProfile = {
  profileId: "scroll.v1",
  width: 0.32,
  length: 0.8,
  thickness: 0.003,
  marginTeeth: 0,
  prepare(seed) {
    const skew = 0.025 * Math.cos(seed * 0.125);
    return (u, t) => {
      const edge = 2 * u - 1;
      const x = edge * (0.11 + 0.05 * Math.sin(Math.PI * t));
      return {
        open: [x + skew * t * t, 0.8 * t, 0.11 * edge * x + 0.06 * t * t],
        folded: [
          0.12 * Math.sin(edge),
          0.76 * t,
          0.09 * (Math.cos(edge) - 1) + 0.13 * t,
        ],
        color: [0.3 + 0.56 * t, 0.48, 0.46 + 0.2 * u],
      };
    };
  },
};
