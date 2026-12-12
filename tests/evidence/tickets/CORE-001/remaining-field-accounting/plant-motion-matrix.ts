/** Evidence-local accounting of mutable authored state, not a solver or definition schema. */
import type { PlantMotion } from "../../../../../lib/flowers/wind";
type FieldDisposition =
  (typeof import("./field-matrix"))["flowerProps"]["scale"];
const state = (
  units: FieldDisposition["units"],
  preserve: string,
): FieldDisposition => ({
  disposition: "preserve-value",
  owner: "motion",
  units,
  preserve,
  evidence: "plant",
});

export const plantMotion = {
  x: state(
    "unresolved-source-length",
    "Mutable per-instance source-local x displacement: spring value plus garden contact corrections. Not meters, a definition coordinate or shared spring state.",
  ),
  z: state(
    "unresolved-source-length",
    "Mutable per-instance source-local z displacement: spring value plus garden contact corrections. Not meters, a definition coordinate or shared spring state.",
  ),
  drop: state(
    "unresolved-source-length",
    "Authored source-local vertical drop derived from x/z squared over bendingLength with coefficient0.6. Preserve the source relation without SI calibration or a new solver.",
  ),
  contact: state(
    "authored-coefficient",
    "Mutable authored contact-response scalar: garden entry.pressure then damped toward zero. The name pressure does not establish Pascals, force or measured tissue response.",
  ),
  contactAngle: state(
    "radians",
    "Mutable contact direction from atan2(-dx,-dz), consumed by the petal response. It is an angle, not elapsed time or a shared placement orientation.",
  ),
  air: state(
    "authored-coefficient",
    "Absolute authored windLoad magnitude recomputed on unpaused frames, including reducedMotion. Motion coupling may be suppressed while this value remains nonzero; not m/s or Pascals.",
  ),
} satisfies Record<keyof PlantMotion, FieldDisposition>;

export const motionStatePolicy = {
  storage: "mutable-per-instance",
  sharedBetweenInstances: false,
  partOfImmutableDefinition: false,
  hostOwnsScheduling: true,
  authoredFrameMayBePaused: true,
  sourceLengthToMeters: null,
  contactIsSIPressure: false,
  airIsPhysicalVelocity: false,
  airIsSIPressure: false,
  airComputedForUnpausedReducedMotion: true,
  airCanRemainNonzeroUnderReducedMotion: true,
  assessment: "source-accounting-only-not-runtime-replay",
} as const;
