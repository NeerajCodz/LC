import type { FlowerProps, FlowerStructure } from "@/lib/flowers/types";
import { BASE_STRUCTURE } from "@/lib/flowers/structure";
import { FlowerPlant } from "../FlowerPlant";
import { SpecimenAssembly } from "../SpecimenAssembly";
import { BotanicalStem, type StemAnatomy } from "../BotanicalStem";
import type { StemProps } from "../Stem";
import type { FlowerOrgansProps } from "../FloralParts";
import {
  JADE_VINE_HEAD_CENTER,
  JADE_VINE_MODEL,
  JADE_VINE_STEM_LENGTH,
  JADE_VINE_SUPPORT_HEIGHT,
} from "./jadeVineGeometry";
import {
  JADE_VINE_FOLIAGE_NODES,
  JADE_VINE_LEAF_TILT,
  JADE_VINE_SHOOT_POINTS,
} from "./jadeVineLeaf";
import { JadeVineLeaf } from "./JadeVineFoliage";

export const jadeVineStructure: FlowerStructure = {
  ...BASE_STRUCTURE,
  layers: [],
  headRadius: 0.96,
  headCenter: JADE_VINE_HEAD_CENTER,
  headTilt: 0,
  previewScale: 1.38,
  stemLength: JADE_VINE_STEM_LENGTH,
  stemRadius: 0.026,
  supportHeight: JADE_VINE_SUPPORT_HEIGHT,
  leafCount: 4,
  calyx: false,
  airbornePollen: false,
  simulatedSurfaces: true,
  portraitBounds: { min: [-0.88, -3.1, -0.78], max: [0.7, 0.22, 0.98] },
};

const anatomy: StemAnatomy = {
  axis: false,
  color: "#6e6850",
  leafTilt: JADE_VINE_LEAF_TILT,
  extras: [
    {
      points: JADE_VINE_SHOOT_POINTS,
      radius: 0.032,
      endRadius: 0.018,
      color: "#6e6850",
    },
  ],
  nodes: JADE_VINE_FOLIAGE_NODES,
};

function JadeVineStem(props: StemProps) {
  return (
    <BotanicalStem {...props} anatomy={anatomy} LeafComponent={JadeVineLeaf} />
  );
}

function JadeVineOrgans(props: FlowerOrgansProps) {
  return (
    <SpecimenAssembly
      {...props}
      type="jade-vine"
      model={JADE_VINE_MODEL}
      raycastCages
    />
  );
}

export function JadeVine(props: Omit<FlowerProps, "type">) {
  return (
    <FlowerPlant
      {...props}
      type="jade-vine"
      structure={jadeVineStructure}
      Organs={JadeVineOrgans}
      StemComponent={JadeVineStem}
    />
  );
}
