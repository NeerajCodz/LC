import { useMemo } from "react";
import type { FlowerProps, FlowerStructure } from "@/lib/flowers/types";
import { BASE_STRUCTURE } from "@/lib/flowers/structure";
import { FlowerPlant } from "../FlowerPlant";
import { SpecimenAssembly } from "../SpecimenAssembly";
import { BotanicalStem, type StemAnatomy } from "../BotanicalStem";
import type { StemProps } from "../Stem";
import type { FlowerOrgansProps } from "../FloralParts";
import {
  BORAGE_HEAD_CENTER,
  BORAGE_MODEL,
  borageStemHairs,
} from "./borageGeometry";
import { BORAGE_FOLIAGE_NODES, BORAGE_LEAF_TILT } from "./borageLeaf";
import { BorageLeaf } from "./BorageFoliage";

export const borageStructure: FlowerStructure = {
  ...BASE_STRUCTURE,
  layers: [],
  headRadius: 0.92,
  headCenter: BORAGE_HEAD_CENTER,
  headTilt: 0,
  cameraElevation: 0.04,
  previewScale: 1.06,
  stemLength: 1.72,
  stemRadius: 0.032,
  leafCount: 5,
  calyx: false,
  airbornePollen: false,
  simulatedSurfaces: true,
  portraitBounds: { min: [-0.79, -1.78, -0.72], max: [1.07, 0.58, 0.87] },
};

const anatomy: StemAnatomy = {
  color: "#6b8b4d",
  leafTilt: BORAGE_LEAF_TILT,
  nodes: BORAGE_FOLIAGE_NODES,
};

function BorageStem(props: StemProps) {
  const hairyAnatomy = useMemo(
    () => ({
      ...anatomy,
      extras: borageStemHairs(
        props.quality,
        props.structure.stemLength,
        props.structure.stemRadius,
      ),
    }),
    [props.quality, props.structure.stemLength, props.structure.stemRadius],
  );
  return (
    <BotanicalStem
      {...props}
      anatomy={hairyAnatomy}
      LeafComponent={BorageLeaf}
    />
  );
}

function BorageOrgans(props: FlowerOrgansProps) {
  return (
    <SpecimenAssembly
      {...props}
      type="borage"
      model={BORAGE_MODEL}
      raycastCages
    />
  );
}

export function Borage(props: Omit<FlowerProps, "type">) {
  return (
    <FlowerPlant
      {...props}
      type="borage"
      structure={borageStructure}
      Organs={BorageOrgans}
      StemComponent={BorageStem}
    />
  );
}
