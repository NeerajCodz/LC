import { sampleBorageBristles, type BristleCarrier } from "../reference-bristles/index.mjs";

type Mesh = Parameters<typeof sampleBorageBristles>[0];
type PortraitCarrier = BristleCarrier & { maxGuardStretch?: number };

// Visual calibration for the portrait, not measured trichome dimensions.
// Density is roots per square visible-shoot-height. Length is a fraction
// of the baked transverse band: the fringe tapers with a shaft or blade.
const wall = ["wall"];
const outer = ["outer"];
const trunk: PortraitCarrier = {
  charts: wall,
  style: { region: "stem", density: 52000, minLength: 0.17, maxLength: 0.32, radiusScale: 0.84 },
  maxGuardStretch: 1.85,
};
const cyme: PortraitCarrier = {
  charts: ["wall", "pedicel-seat"],
  style: { region: "stem", density: 62000, minLength: 0.23, maxLength: 0.45, radiusScale: 0.82 },
  maxGuardStretch: 1.80,
};
const pedicel: PortraitCarrier = {
  charts: wall,
  style: { region: "pedicel", density: 102000, minLength: 0.31, maxLength: 0.64, radiusScale: 0.73 },
  maxGuardStretch: 1.75,
};
// A blade band is much broader than a stem ring. Shorter, finer strands
// keep the dense foliage nap from becoming a second opaque silhouette.
const leaf: BristleCarrier = {
  charts: ["blade"],
  style: { region: "leaf", density: 42000, minLength: 0.027, maxLength: 0.067, radiusScale: 0.53 },
};
const bract: BristleCarrier = {
  charts: leaf.charts,
  style: { region: "bract", density: 64000, minLength: 0.090, maxLength: 0.215, radiusScale: 0.53 },
};
// The tiny blade needs one more sample in its rounded chart count to cover the underside.
const smallerBract: BristleCarrier = {
  ...bract,
  style: { ...bract.style, density: 66000 },
};
const matureCup: PortraitCarrier = {
  charts: outer,
  style: { region: "calyx", density: 250000, minLength: 0.115, maxLength: 0.24, radiusScale: 0.57 },
  maxGuardStretch: 1.82,
};
const matureSepal: PortraitCarrier = {
  charts: outer,
  style: { region: "calyx", density: 300000, minLength: 0.29, maxLength: 0.62, radiusScale: 0.59 },
  maxGuardStretch: 1.72,
};
const youngShoulder: PortraitCarrier = {
  charts: outer,
  style: { region: "bud", density: 315000, minLength: 0.13, maxLength: 0.27, radiusScale: 0.56 },
  maxGuardStretch: 1.78,
};
const youngSepal: PortraitCarrier = {
  charts: outer,
  style: { region: "bud", density: 370000, minLength: 0.31, maxLength: 0.63, radiusScale: 0.56 },
  maxGuardStretch: 1.70,
};

const shoot = "borage-reference-shoot/";
const head = "/head/";
const mature = "borage-original/cluster/1/";
const young = "borage-reference-head/young/";

function portraitCarrier(owner: string): PortraitCarrier | undefined {
  if (!owner.startsWith(shoot)) return;
  const part = owner.slice(shoot.length);
  if (part === "trunk") return trunk;
  if (/^(?:cyme|collar)\/[^/]+$/.test(part)) return cyme;
  if (/^pedicel(?:-collar)?\/[^/]+$/.test(part)) return pedicel;
  if (part === "foliage/lower-cauline" || part === "foliage/upper-cauline") return leaf;
  if (part === "foliage/larger-terminal") return bract;
  if (part === "foliage/smaller-terminal") return smallerBract;
  if (!part.startsWith("pedicel/")) return;

  // Each mounted copy preserves the donor owner and chart after its own
  // head prefix. Only the fused calyx and sepal exterior, never returns,
  // margins, the separate young receptacle or any corolla tissue.
  const mount = part.indexOf(head);
  if (mount < 0) return;
  const donor = part.slice(mount + head.length);
  if (donor === mature + "calyx") return matureCup;
  if (donor.startsWith(mature) && /^sepal\/[0-4]$/.test(donor.slice(mature.length))) return matureSepal;
  if (donor === young + "calyx") return youngShoulder;
  if (donor.startsWith(young) && /^calyx\/sepal\/[0-4]$/.test(donor.slice(young.length))) return youngSepal;
}

/** Neutral strands for the pale bristle material. Face ordinals and barycentrics
 * refer to the finished portrait's original triangle order in Float32 space.
 */
export function buildBorageReferencePortraitBristles(mesh: Mesh) {
  const bristles = sampleBorageBristles(mesh, portraitCarrier);
  const { roots, bends, tips, faceIndices, barycentric } = bristles;
  const guardShare = 0.075;
  let owner: string | undefined;
  let maxGuardStretch: number | undefined;
  for (let i = 0, j = 0; i < faceIndices.length; i++, j += 3) {
    const source = mesh.faceOwners[faceIndices[i]];
    if (source !== owner) {
      owner = source;
      maxGuardStretch = portraitCarrier(source)?.maxGuardStretch;
    }
    if (maxGuardStretch === undefined) continue;

    // Choose sparse guards from the rooted samples, independent of other
    // carriers' counts. Stretch about the root without thickening the strand.
    const bits = Math.imul(barycentric[j] * 0x100000, 0x9e3779b1)
      ^ Math.imul(barycentric[j + 1] * 0x100000, 0x85ebca77);
    const draw = (bits >>> 0) / 0x100000000;
    if (draw >= guardShare) continue;
    const stretch = maxGuardStretch - 0.15 * draw / guardShare;
    for (let k = j; k < j + 3; k++) {
      const root = roots[k];
      bends[k] = root + (bends[k] - root) * stretch;
      tips[k] = root + (tips[k] - root) * stretch;
    }
  }
  return bristles;
}
