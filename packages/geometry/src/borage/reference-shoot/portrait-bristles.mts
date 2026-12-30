import { sampleBorageBristles, type BristleCarrier } from "../reference-bristles/index.mjs";

type Mesh = Parameters<typeof sampleBorageBristles>[0];

// Density is roots per square visible-shoot-height. Length is a fraction
// of the baked transverse band: the fringe tapers with a shaft or blade.
const wall = ["wall"];
const outer = ["outer"];
const trunk: BristleCarrier = {
  charts: wall,
  style: { region: "stem", density: 10600, minLength: 0.17, maxLength: 0.39, radiusScale: 0.85 },
};
const cyme: BristleCarrier = {
  charts: ["wall", "pedicel-seat"],
  style: { region: "stem", density: 17600, minLength: 0.24, maxLength: 0.55, radiusScale: 0.82 },
};
const pedicel: BristleCarrier = {
  charts: wall,
  style: { region: "pedicel", density: 45500, minLength: 0.36, maxLength: 0.76, radiusScale: 0.77 },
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
const matureCup: BristleCarrier = {
  charts: outer,
  style: { region: "calyx", density: 92000, minLength: 0.13, maxLength: 0.29, radiusScale: 0.64 },
};
const matureSepal: BristleCarrier = {
  charts: outer,
  style: { region: "calyx", density: 120000, minLength: 0.33, maxLength: 0.71, radiusScale: 0.62 },
};
const youngShoulder: BristleCarrier = {
  charts: outer,
  style: { region: "bud", density: 126000, minLength: 0.15, maxLength: 0.31, radiusScale: 0.60 },
};
const youngSepal: BristleCarrier = {
  charts: outer,
  style: { region: "bud", density: 153000, minLength: 0.37, maxLength: 0.75, radiusScale: 0.58 },
};

const shoot = "borage-reference-shoot/";
const head = "/head/";
const mature = "borage-original/cluster/1/";
const young = "borage-reference-head/young/";

function portraitCarrier(owner: string): BristleCarrier | undefined {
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
  return sampleBorageBristles(mesh, portraitCarrier);
}
