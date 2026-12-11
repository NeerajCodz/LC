/** @typedef {readonly [number, number, number]} Vec3 */
/** @typedef {{handedness: "right", up: "+Y", forward: "+Z", lengthUnit: "m"}} Frame */
/**
 * @typedef {{
 *   id: "authored-synthetic-rest" | "authored-synthetic-perturbed",
 *   timeSeconds: 0,
 *   translation: Vec3,
 *   rotationXYZW: readonly [0, 0, 0, 1]
 * }} Pose
 */

/** @param {unknown} value @returns {value is Vec3} */
function isFiniteTriple(value) {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    [0, 1, 2].every((axis) => Number.isFinite(value[axis]))
  );
}

/**
 * One neutral, authored synthetic bilinear patch. Corners are p00,p10,p01,p11.
 * Only translation at the declared static pose is modeled. Quantize each local
 * output coordinate once; there is no renderer, clock, callback or world pose.
 * @param {{frame: Frame, pose: Pose, controlPoints: readonly [Vec3, Vec3, Vec3, Vec3]}} input
 */
export function sampleBilinearFixture({ frame, pose, controlPoints }) {
  if (
    frame?.handedness !== "right" ||
    frame.up !== "+Y" ||
    frame.forward !== "+Z" ||
    frame.lengthUnit !== "m"
  ) {
    throw new RangeError("expected the canonical local synthetic metre frame");
  }

  const rotation = pose?.rotationXYZW;
  if (
    (pose?.id !== "authored-synthetic-rest" &&
      pose?.id !== "authored-synthetic-perturbed") ||
    pose.timeSeconds !== 0 ||
    !isFiniteTriple(pose.translation) ||
    (pose.id === "authored-synthetic-rest" &&
      pose.translation.some((n) => n !== 0)) ||
    !Array.isArray(rotation) ||
    rotation.length !== 4 ||
    ![0, 0, 0, 1].every((expected, i) => rotation[i] === expected)
  ) {
    throw new RangeError(
      "expected a static authored pose with identity rotation",
    );
  }

  if (
    !Array.isArray(controlPoints) ||
    controlPoints.length !== 4 ||
    ![0, 1, 2, 3].every((i) => isFiniteTriple(controlPoints[i]))
  ) {
    throw new RangeError("expected four finite control-point triples");
  }

  const [p00, p10, p01, p11] = controlPoints;
  const parameters = [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.25, 0.75],
    [0.75, 0.75],
  ];
  const positions = parameters.map(([u, v]) =>
    Object.freeze(
      [0, 1, 2].map((axis) => {
        const low = (1 - u) * p00[axis] + u * p10[axis];
        const high = (1 - u) * p01[axis] + u * p11[axis];
        const local = Math.fround(
          (1 - v) * low + v * high + pose.translation[axis],
        );
        if (!Number.isFinite(local))
          throw new RangeError("sample exceeds finite Float32");
        return local;
      }),
    ),
  );

  return Object.freeze({
    schema: "lc-core-canonical-local-mesh-v1",
    frame: Object.freeze({
      handedness: frame.handedness,
      up: frame.up,
      forward: frame.forward,
      lengthUnit: frame.lengthUnit,
    }),
    calibration: "synthetic-not-measured",
    assetStatus: "synthetic-no-asset",
    pose: Object.freeze({
      id: pose.id,
      timeSeconds: pose.timeSeconds,
      translation: Object.freeze([...pose.translation]),
      rotationXYZW: Object.freeze([...rotation]),
    }),
    positions: Object.freeze(positions),
    triangles: Object.freeze([
      Object.freeze([0, 2, 1]),
      Object.freeze([1, 2, 3]),
    ]),
  });
}
