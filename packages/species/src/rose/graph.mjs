// The stem rises along +Y; azimuth is clockwise from +Z toward +X in this frame.
// Translated-only local frames are deliberate: no second rotation of baked axes.
const whorlKeys = [
  "lgbqrla",
  "ftsmchj",
  "zexgshv",
  "smtrrrp",
  "gzjaoxn",
  "ftycvmo",
];
// Authored positions along a rachis where each petiolule leaves its carrier.
// The blade anchor itself sits beyond this insertion, on the petiolule.
const fractions = {
  qrfamdn: 0.3,
  ebtndoq: 0.34,
  gckplws: 0.68,
  nxqrwha: 0.72,
  ytshqar: 1,
  ypkhdbr: 0.3,
  rzgucqh: 0.34,
  fajyomw: 0.68,
  optudie: 0.72,
  zcmyqvd: 1,
  gvyftzu: 0.3,
  lxnotvi: 0.34,
  wurodix: 0.68,
  mfyckew: 0.72,
  izctnqo: 1,
};
const bearings = { wyxlsqc: 2.75, jvfkscr: -0.24, bdvlksa: 3.86 };
export function buildGraph(manifest) {
  if (
    !manifest.vegetation ||
    manifest.frame !== "RH_Y_UP_Z_FRONT" ||
    manifest.units !== "m"
  )
    throw Error("requires rooted SI sample");
  const nodes = manifest.meshes.map(
    ({ id, parent, role, anchor, parentTranslation: d, whorl, slot }) => {
      const frame = { translation: [...d], rotationXYZW: [0, 0, 0, 1] };
      let attachment = null;
      if (parent !== null) {
        let azimuthRad = Math.atan2(d[0], d[2]),
          axialFraction;
        if (role === "rachis") {
          axialFraction = anchor[1] / manifest.crownBase[1];
          azimuthRad =
            Math.PI / 2 -
            (bearings[id] + 0.057 * Math.sin(manifest.seed * 0.712391));
        } else if (role === "leaflet") axialFraction = fractions[id];
        else if (role === "collar") {
          axialFraction = 1;
          azimuthRad = 0;
        } else {
          const h = d.reduce((a, v, i) => a + v * manifest.axis[i], 0);
          axialFraction = (h + 0.0117) / 0.0136;
        }
        attachment = {
          kind: "inserts-on",
          carrier: parent,
          axialFraction,
          azimuthRad,
        };
      }
      return {
        id,
        parent,
        role,
        frame,
        attachment,
        lineage: "Independent authored garden rose study v1",
        ...(role === "petal"
          ? { symmetry: { group: whorlKeys[whorl], member: slot } }
          : role === "sepal"
            ? { symmetry: { group: "wzztqwb", member: slot } }
            : {}),
      };
    },
  );
  return {
    schemaVersion: "core-preview-1",
    coordinateFrame: manifest.frame,
    origin: "rooted",
    units: { length: "m", angle: "rad", time: "s" },
    calibration: {
      status: "synthetic",
      reference:
        "Authored cut-stem 238 mm; signed SI design coordinates, not specimen measurements.",
    },
    nodes,
  };
}
