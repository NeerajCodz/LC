import type { FlowerProps, FlowerStructure } from "@/lib/flowers/types";
import { BASE_STRUCTURE } from "@/lib/flowers/structure";
import { FlowerPlant } from "../FlowerPlant";
import { SpecimenAssembly } from "../SpecimenAssembly";
import { BotanicalStem, type StemAnatomy } from "../BotanicalStem";
import type { StemProps } from "../Stem";
import type { FlowerOrgansProps } from "../FloralParts";
import { BAT_FLOWER_HEAD_CENTER, BAT_FLOWER_MODEL } from "./batFlowerGeometry";
import { BAT_FLOWER_LEAF_NODES, BAT_FLOWER_LEAF_TILT } from "./batFlowerLeaf";
import { BatFlowerLeaf } from "./BatFlowerFoliage";

export const batFlowerStructure: FlowerStructure = {
  ...BASE_STRUCTURE,
  layers: [],
  headRadius: 1.05,
  headCenter: BAT_FLOWER_HEAD_CENTER,
  headTilt: 0,
  cameraElevation: 0.1,
  previewScale: 1.06,
  stemLength: 2.05,
  stemRadius: 0.032,
  leafCount: 5,
  calyx: false,
  airbornePollen: false,
  simulatedSurfaces: true,
  portraitBounds: { min: [-1.22, -2.1, -1.22], max: [1.22, 1.0, 1.15] },
};

const anatomy: StemAnatomy = {
  color: "#3f5f35",
  leafTilt: BAT_FLOWER_LEAF_TILT,
  nodes: BAT_FLOWER_LEAF_NODES,
};

function BatFlowerStem(props: StemProps) {
  return (
    <BotanicalStem {...props} anatomy={anatomy} LeafComponent={BatFlowerLeaf} />
  );
}

function BatFlowerOrgans(props: FlowerOrgansProps) {
  return (
    <SpecimenAssembly
      {...props}
      type="bat-flower"
      model={BAT_FLOWER_MODEL}
      raycastCages
    />
  );
}

export function BatFlower(props: Omit<FlowerProps, "type">) {
  return (
    <FlowerPlant
      {...props}
      type="bat-flower"
      structure={batFlowerStructure}
      Organs={BatFlowerOrgans}
      StemComponent={BatFlowerStem}
    />
  );
}
