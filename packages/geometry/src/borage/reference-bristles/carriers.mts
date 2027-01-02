// Positive allowlist of exterior charts on the reviewed all-bract snapshot.
// An owner by itself is insufficient: calyces also own the chamber side and
// some stem owners still own construction caps.
type Style = {
  region: string;
  density: number;
  minLength: number;
  maxLength: number;
};

export type Carrier = {
  style: Style;
  charts: readonly string[];
  singleBand?: readonly string[];
  segmentedWall?: true;
  sharedHood?: true;
};

const stem = { region: "stem", density: 6300, minLength: 0.16, maxLength: 0.40 };
const fork = { region: "stem", density: 5300, minLength: 0.12, maxLength: 0.31 };
const pedicel = { region: "pedicel", density: 14550, minLength: 0.31, maxLength: 0.68 };
const calyx = { region: "calyx", density: 30500, minLength: 0.24, maxLength: 0.53 };
const bud = { region: "bud", density: 36500, minLength: 0.22, maxLength: 0.49 };
const bract = { region: "bract", density: 4200, minLength: 0.14, maxLength: 0.33 };
const leaf = { region: "leaf", density: 2750, minLength: 0.045, maxLength: 0.15 };
const leafStalk = { region: "leaf", density: 4000, minLength: 0.19, maxLength: 0.43 };

const axis = { style: stem, charts: ["wall", "distal", "middle", "upper-original"] };
const basalStem = { style: stem, charts: ["wall"] };
const forkWall = { style: fork, charts: ["wall"] };
const lowerPedicel = { style: pedicel, charts: ["wall"], segmentedWall: true } as const;
const upperPedicel = { style: pedicel, charts: ["wall"] };
const matureCalyx = { style: calyx, charts: ["outer"] };
const matureNeck = { style: calyx, charts: ["neck"] };
const fifthCalyx = { style: bud, charts: ["outer"] };
const fifthNeck = { style: bud, charts: ["neck", "outer"], singleBand: ["neck"] };
const sixthHood = { style: bud, charts: ["outer"], sharedHood: true } as const;
const sixthNeck = { style: bud, charts: ["mount", "neck"], singleBand: ["mount"] };
const bractBlade = { style: bract, charts: ["blade"] };
const leafBlade = { style: leaf, charts: ["lamina"] };
const petiole = { style: leafStalk, charts: ["shaft"] };
const leafCollar = { style: leafStalk, charts: ["collar"] };

export function referenceBristleCarrier(owner: string): Carrier | undefined {
  switch (owner) {
    case "borage-preview/stalk/0": return axis;
    case "borage-original/subtending-shoot/stem": return basalStem;
    case "borage-original/subtending-shoot/leaf-node": return leafCollar;
    case "borage-original/lower-leaf/0/petiole": return petiole;
    case "borage-original/lower-leaf/0/blade": return leafBlade;
    case "borage-original/cluster/5/receptacle": return fifthNeck;
    case "borage-original/cluster/5/calyx": return fifthCalyx;
    case "borage-original/cluster/6/receptacle": return sixthNeck;
    default:
      if (/^borage-preview\/stalk\/[1-4]$/.test(owner)) return lowerPedicel;
      if (/^borage-preview\/stalk\/[56]$/.test(owner)) return upperPedicel;
      if (/^borage-fork\/collar\/0-[1-6]$/.test(owner)) return forkWall;
      if (/^borage-original\/cluster\/[1-4]\/(?:calyx|sepal\/[0-4])$/.test(owner)) return matureCalyx;
      if (/^borage-original\/cluster\/[2-4]\/receptacle$/.test(owner)) return matureNeck;
      if (/^borage-original\/cluster\/6\/calyx\/sepal\/[0-4]$/.test(owner)) return sixthHood;
      if (/^borage-original\/cyme\/bract\/[0-2]$/.test(owner)) return bractBlade;
  }
}
