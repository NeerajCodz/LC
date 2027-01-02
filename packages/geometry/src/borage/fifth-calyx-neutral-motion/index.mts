import { buildBorageFifthYoungAndroecium } from "../fifth-young-androecium/index.mjs";
import {
  checkReceipt,
  compileFifthNeutralField,
  type FifthNeutralSource,
} from "./field.mjs";
import { fifthNeutralSample, fifthNeutralSubdivisions } from "./interval.mjs";

/** Private static diagnostic only. The optional receipt must be the
 * actual fifth-stamen/sixth-pad composite; the historical static
 * reader is a separate authority. No caller-supplied deformation. */
export function prepareBorageFifthCalyxNeutralSamples(
  receipt?: FifthNeutralSource,
) {
  const source = buildBorageFifthYoungAndroecium();
  if (receipt !== undefined) checkReceipt(source, receipt);
  const field = compileFifthNeutralField(source);
  return {
    pose(weight: number) {
      const sample = fifthNeutralSample(weight),
        t = sample / fifthNeutralSubdivisions;
      // Deep-copy original stage/IDs and the two held buffers for each
      // sample. A receipt or returned mutable array can never affect it.
      const copy = structuredClone(source);
      if (sample !== 0)
        for (const [i, to] of field)
          for (let k = 0; k < 3; k++) {
            const j = 3 * i + k;
            const x =
              sample === fifthNeutralSubdivisions
                ? to[k]
                : (1 - t) * source.referencePosition[j] + t * to[k];
            copy.referencePosition[j] = x;
            copy.position[j] = Math.fround(x);
          }
      return {
        ...copy,
        neutralFifthPose: {
          kind: "fifth-calyx-neutral-sampled",
          family: "folded-to-distal-flare",
          sample,
          weight: t,
          intervals: "not-certified",
        } as const,
      };
    },
  };
}
export function buildBorageFifthCalyxNeutralPose(weight: number) {
  fifthNeutralSample(weight);
  return prepareBorageFifthCalyxNeutralSamples().pose(weight);
}
