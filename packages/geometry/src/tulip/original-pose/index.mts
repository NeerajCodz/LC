import {
  cross,
  dot,
  mul,
  norm,
  sub,
  type Vec,
} from "../original-rooted/frame.mjs";
import { buildTulipOriginalStamens } from "../original-stamens/index.mjs";

type OriginalR4 = ReturnType<typeof buildTulipOriginalStamens>;
type Tepal = OriginalR4["tepals"][number];
type Draw = { lean: number; curl: number };

// Inset distances in uncalibrated authored R. The first trial leans the
// blade inward; the second puts more of its draw above the broad shoulder.
const trials = {
  "cup-inward-1": {
    outer: { lean: 0.056, curl: 0.02 },
    inner: { lean: 0.034, curl: 0.016 },
  },
  "cup-inward-2": {
    outer: { lean: 0.064, curl: 0.086 },
    inner: { lean: 0.043, curl: 0.057 },
  },
};

function ramp(from: number, to: number, h: number) {
  const t = Math.max(0, Math.min(1, (h - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function drawInward(r4: OriginalR4, tepal: Tepal, { lean, curl }: Draw) {
  const { referencePosition, position } = r4;
  const { p, n } = r4.head.frame;
  const { rim, sections, tip } = tepal;
  const center: Vec = [0, 0, 0];
  for (const i of rim)
    for (let k = 0; k < 3; k++)
      center[k] += referencePosition[3 * i + k] - p[k];
  const outward = norm(sub(center, mul(n, dot(center, n))));
  const lateral = cross(n, outward);

  function project(i: number, axis: Vec) {
    const j = 3 * i;
    return (
      referencePosition[j] * axis[0] +
      referencePosition[j + 1] * axis[1] +
      referencePosition[j + 2] * axis[2]
    );
  }
  function move(i: number, inset: Vec) {
    const j = 3 * i;
    for (let k = 0; k < 3; k++) {
      const x = referencePosition[j + k] - inset[k];
      referencePosition[j + k] = x;
      position[j + k] = x;
    }
  }

  // Read the width from the physical chart, including both rolled returns.
  const spans = sections.map((ids) => {
    let low = Infinity,
      high = -Infinity;
    for (const i of ids) {
      const y = project(i, lateral);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    return high - low;
  });
  const width = Math.max(...spans);
  const shoulder = spans.indexOf(width);
  // Keep the port rim, throat, and insertion fan through the first row
  // reaching half the shoulder span. Start the draw on the free blade.
  const knee = spans.findIndex((span) => span >= width / 2);
  const kneeHeight = project(sections[knee][0], n);
  const shoulderHeight = project(sections[shoulder][0], n);
  const tipHeight = project(tip, n);

  // All points in a chart row move together: the two skins and both
  // margin returns keep their original cross-section and connectivity.
  for (let j = knee + 1; j < sections.length; j++) {
    const ids = sections[j];
    const h = project(ids[0], n);
    const inset = mul(
      outward,
      lean * ramp(kneeHeight, tipHeight, h) +
        curl * ramp(shoulderHeight, tipHeight, h),
    );
    for (const i of ids) move(i, inset);
  }
  move(tip, mul(outward, lean + curl));
}

/** Independent coordinate trials on the exact R4 population, not lifecycle poses. */
export function buildTulipOriginalPose(candidate: "r4" | keyof typeof trials) {
  if (
    typeof candidate !== "string" ||
    (candidate !== "r4" && !Object.hasOwn(trials, candidate))
  )
    throw new RangeError("Unknown Tulip original pose candidate");

  const r4 = buildTulipOriginalStamens();
  if (candidate !== "r4") {
    const { outer, inner } = trials[candidate];
    for (const tepal of r4.tepals) drawInward(r4, tepal, outer);
    for (const tepal of r4.innerTepals) drawInward(r4, tepal, inner);
  }
  return { ...r4, poseCandidate: candidate };
}
