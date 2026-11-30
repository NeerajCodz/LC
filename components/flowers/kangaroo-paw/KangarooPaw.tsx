import type { FlowerProps, FlowerStructure } from "@/lib/flowers/types";
import { BASE_STRUCTURE } from "@/lib/flowers/structure";
import { FlowerPlant } from "../FlowerPlant";
import { SpecimenAssembly } from "../SpecimenAssembly";
import { BotanicalStem, type StemAnatomy } from "../BotanicalStem";
import type { StemProps } from "../Stem";
import type { FlowerOrgansProps } from "../FloralParts";
import {
  KANGAROO_PAW_HEAD_CENTER,
  KANGAROO_PAW_MODEL,
} from "./kangarooPawGeometry";
import { KANGAROO_PAW_LEAF_TILT } from "./kangarooPawLeaf";
import { KangarooPawLeaf } from "./KangarooPawFoliage";

export const kangarooPawStructure: FlowerStructure = {
  ...BASE_STRUCTURE,
  layers: [],
  headRadius: 0.92,
  headCenter: KANGAROO_PAW_HEAD_CENTER,
  headTilt: 0,
  cameraElevation: 0.14,
  previewScale: 1.08,
  stemLength: 1.95,
  stemRadius: 0.028,
  leafCount: 8,
  calyx: false,
  airbornePollen: false,
  simulatedSurfaces: true,
  portraitBounds: { min: [-0.74, -2.02, -0.22], max: [0.74, 1.08, 1.06] },
};

const anatomy: StemAnatomy = {
  color: "#981a25",
  leafTilt: KANGAROO_PAW_LEAF_TILT,
  nodes: [
    {
      t: 0.012,
      angle: 0,
      offset: [-0.025 * Math.sin(0.012 * Math.PI), 0, 0],
    },
  ],
  extras: [
    {
      points: [
        [0, -1.95, 0],
        [0.004, -1.82, 0],
        [0.008, -1.69, 0],
      ],
      radius: 0.036,
      endRadius: 0.029,
      color: "#6b473a",
    },
  ],
};

function KangarooPawStem(props: StemProps) {
  return (
    <BotanicalStem
      {...props}
      anatomy={anatomy}
      LeafComponent={KangarooPawLeaf}
    />
  );
}

function KangarooPawOrgans(props: FlowerOrgansProps) {
  return (
    <SpecimenAssembly
      {...props}
      type="kangaroo-paw"
      model={KANGAROO_PAW_MODEL}
      raycastCages
    />
  );
}

export function KangarooPaw(props: Omit<FlowerProps, "type">) {
  return (
    <FlowerPlant
      {...props}
      type="kangaroo-paw"
      structure={kangarooPawStructure}
      Organs={KangarooPawOrgans}
      StemComponent={KangarooPawStem}
    />
  );
}
