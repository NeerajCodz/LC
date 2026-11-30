import type { FlowerProps, FlowerStructure } from "@/lib/flowers/types";
import { BASE_STRUCTURE } from "@/lib/flowers/structure";
import { FlowerPlant } from "../FlowerPlant";
import { SpecimenAssembly } from "../SpecimenAssembly";
import { BotanicalStem, type StemAnatomy } from "../BotanicalStem";
import type { StemProps } from "../Stem";
import type { FlowerOrgansProps } from "../FloralParts";
import { NIGELLA_HEAD_CENTER, NIGELLA_MODEL } from "./nigellaGeometry";
import {
  NIGELLA_FOLIAGE_NODES,
  NIGELLA_LEAF_TILT,
  nigellaStemPoint,
} from "./nigellaLeaf";
import { NigellaLeaf } from "./NigellaFoliage";

export const nigellaStructure: FlowerStructure = {
  ...BASE_STRUCTURE,
  layers: [],
  headRadius: 1.08,
  headCenter: NIGELLA_HEAD_CENTER,
  headTilt: 0,
  cameraElevation: 0.2,
  previewScale: 1.05,
  stemLength: 1.85,
  stemRadius: 0.022,
  leafCount: 6,
  calyx: false,
  airbornePollen: false,
  simulatedSurfaces: true,
  portraitBounds: { min: [-0.94, -1.9, -0.64], max: [0.94, 1.18, 1.34] },
};

const anatomy: StemAnatomy = {
  axis: false,
  color: "#598047",
  leafTilt: NIGELLA_LEAF_TILT,
  extras: [
    {
      points: Array.from({ length: 13 }, (_, i) =>
        nigellaStemPoint(i / 12, nigellaStructure.stemLength),
      ),
      radius: 0.024,
      endRadius: 0.021,
      color: "#598047",
    },
  ],
  nodes: NIGELLA_FOLIAGE_NODES,
};

function NigellaStem(props: StemProps) {
  return (
    <BotanicalStem {...props} anatomy={anatomy} LeafComponent={NigellaLeaf} />
  );
}

function NigellaOrgans(props: FlowerOrgansProps) {
  return (
    <SpecimenAssembly
      {...props}
      type="nigella"
      model={NIGELLA_MODEL}
      raycastCages
    />
  );
}

export function Nigella(props: Omit<FlowerProps, "type">) {
  return (
    <FlowerPlant
      {...props}
      type="nigella"
      structure={nigellaStructure}
      Organs={NigellaOrgans}
      StemComponent={NigellaStem}
    />
  );
}
