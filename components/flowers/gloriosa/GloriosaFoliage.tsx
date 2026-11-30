import type { Quality } from "@/lib/flowers/types";
import { BotanicalBlade, type BladePigment } from "../BotanicalBlade";
import { OrganicPart } from "../FloralParts";
import {
  GLORIOSA_LEAF_COLLAR,
  GLORIOSA_TENDRIL,
  createGloriosaLeaf,
} from "./gloriosaLeaf";

const pigment: BladePigment = {
  color: "#3f7438",
  underside: "#679153",
  vein: "#7aa65a",
  roughness: 0.42,
  undersideRoughness: 0.58,
  venation: "parallel",
};

export function GloriosaLeaf({ quality }: { quality: Quality }) {
  return (
    <group rotation={[0, Math.PI, 0]}>
      <BotanicalBlade
        type="gloriosa"
        quality={quality}
        create={createGloriosaLeaf}
        pigment={pigment}
      />
      <OrganicPart
        quality={quality}
        points={GLORIOSA_LEAF_COLLAR.points}
        radius={GLORIOSA_LEAF_COLLAR.radius}
        endRadius={GLORIOSA_LEAF_COLLAR.endRadius}
        color={GLORIOSA_LEAF_COLLAR.color}
      />
      <OrganicPart
        quality={quality}
        points={GLORIOSA_TENDRIL.points}
        radius={GLORIOSA_TENDRIL.radius}
        endRadius={GLORIOSA_TENDRIL.endRadius}
        color={GLORIOSA_TENDRIL.color}
      />
    </group>
  );
}
