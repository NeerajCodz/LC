import type { Quality } from "@/lib/flowers/types";
import { BotanicalBlade, type BladePigment } from "../BotanicalBlade";
import { OrganicPart } from "../FloralParts";
import { BAT_FLOWER_PETIOLE, createBatFlowerLeaf } from "./batFlowerLeaf";

const pigment: BladePigment = {
  color: "#224a2b",
  underside: "#4b6c46",
  vein: "#5a8249",
  roughness: 0.36,
  undersideRoughness: 0.56,
  venation: "pinnate",
};

export function BatFlowerLeaf({ quality }: { quality: Quality }) {
  return (
    <group rotation={[0, Math.PI, 0]}>
      <BotanicalBlade
        type="bat-flower"
        quality={quality}
        create={createBatFlowerLeaf}
        pigment={pigment}
      />
      <OrganicPart
        quality={quality}
        points={BAT_FLOWER_PETIOLE.points}
        radius={BAT_FLOWER_PETIOLE.radius}
        endRadius={BAT_FLOWER_PETIOLE.endRadius}
        color={BAT_FLOWER_PETIOLE.color}
      />
    </group>
  );
}
