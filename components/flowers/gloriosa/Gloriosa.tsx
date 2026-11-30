import type { FlowerProps, FlowerStructure } from "@/lib/flowers/types";
import { BASE_STRUCTURE } from "@/lib/flowers/structure";
import { FlowerPlant } from "../FlowerPlant";
import { SpecimenAssembly } from "../SpecimenAssembly";
import { BotanicalStem, type StemAnatomy } from "../BotanicalStem";
import type { StemProps } from "../Stem";
import type { FlowerOrgansProps } from "../FloralParts";
import { GLORIOSA_HEAD_CENTER, GLORIOSA_MODEL } from "./gloriosaGeometry";
import {
  GLORIOSA_FOLIAGE_NODES,
  GLORIOSA_LEAF_TILT,
  gloriosaStemPoint,
} from "./gloriosaLeaf";
import { GloriosaLeaf } from "./GloriosaFoliage";

export const gloriosaStructure: FlowerStructure = {
  ...BASE_STRUCTURE,
  layers: [],
  headRadius: 1.05,
  headCenter: GLORIOSA_HEAD_CENTER,
  headTilt: 0,
  cameraElevation: 0.14,
  previewScale: 1.08,
  stemLength: 1.85,
  stemRadius: 0.024,
  supportHeight: 0.52,
  leafCount: 5,
  calyx: false,
  airbornePollen: false,
  simulatedSurfaces: true,
  portraitBounds: { min: [-0.88, -1.9, -0.78], max: [0.92, 0.96, 1.42] },
};

const anatomy: StemAnatomy = {
  axis: false,
  color: "#578043",
  leafTilt: GLORIOSA_LEAF_TILT,
  extras: [
    {
      points: Array.from({ length: 13 }, (_, i) =>
        gloriosaStemPoint(i / 12, gloriosaStructure.stemLength),
      ),
      radius: 0.029,
      endRadius: 0.021,
      color: "#578043",
    },
  ],
  nodes: GLORIOSA_FOLIAGE_NODES,
};

function GloriosaStem(props: StemProps) {
  return (
    <BotanicalStem {...props} anatomy={anatomy} LeafComponent={GloriosaLeaf} />
  );
}

function GloriosaOrgans(props: FlowerOrgansProps) {
  return (
    <SpecimenAssembly
      {...props}
      type="gloriosa"
      model={GLORIOSA_MODEL}
      raycastCages
    />
  );
}

export function Gloriosa(props: Omit<FlowerProps, "type">) {
  return (
    <FlowerPlant
      {...props}
      type="gloriosa"
      structure={gloriosaStructure}
      Organs={GloriosaOrgans}
      StemComponent={GloriosaStem}
    />
  );
}
