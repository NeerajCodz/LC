import {
  writeLegacyHeadStalkEndpointsPreview,
  type LegacyHeadStalkEndpointsInput,
} from "../../src/legacy-head-stalk-endpoints-preview/index";

const input: LegacyHeadStalkEndpointsInput = {
  root: [0, -0.3, 0],
  tip: [0.2, 0.1, 0.1],
  head: new Float64Array(16),
  stemLength: 1.8,
  supportHeight: 0,
  growth: 0.5,
  motion: { x: 0.1, z: 0, drop: 0.02 },
};
const result: Float64Array = writeLegacyHeadStalkEndpointsPreview(
  new Float64Array(6),
  input,
);
void result;
// @ts-expect-error The caller buffer must carry six Float64 values, not a plain array.
writeLegacyHeadStalkEndpointsPreview([0, 0, 0, 0, 0, 0], input);
writeLegacyHeadStalkEndpointsPreview(new Float64Array(6), {
  ...input,
  // @ts-expect-error A head center is not a resolved head matrix.
  head: [0, 0, 0],
});
writeLegacyHeadStalkEndpointsPreview(new Float64Array(6), {
  ...input,
  // @ts-expect-error Authored coordinates are exact three-number tuples.
  root: [0, -0.3],
});
writeLegacyHeadStalkEndpointsPreview(new Float64Array(6), {
  ...input,
  // @ts-expect-error Motion must include already-resolved drop.
  motion: { x: 0, z: 0 },
});
// @ts-expect-error Readonly input fields cannot be reassigned.
input.growth = 1;
