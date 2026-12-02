import type { Quality } from "@/lib/flowers/types";
import { BotanicalBlade, type BladePigment } from "../BotanicalBlade";
import {
  KANGAROO_PAW_LEAF_POSES,
  createKangarooPawLeaf,
} from "./kangarooPawLeaf";

const pigment: BladePigment = {
  color: "#4f764a",
  underside: "#608558",
  vein: "#7fa36b",
  roughness: 0.54,
  undersideRoughness: 0.62,
  venation: "parallel",
};

export function KangarooPawLeaf({ quality }: { quality: Quality }) {
  return (
    <group rotation={[0, 0.24, -0.1]}>
      <BotanicalBlade
        type="kangaroo-paw"
        quality={quality}
        create={createKangarooPawLeaf}
        pigment={pigment}
        poses={KANGAROO_PAW_LEAF_POSES}
      />
    </group>
  );
}
