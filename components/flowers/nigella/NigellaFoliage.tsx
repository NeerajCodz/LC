import type { Quality } from "@/lib/flowers/types";
import { BotanicalBlade, type BladePigment } from "../BotanicalBlade";
import { createNigellaLeaf } from "./nigellaLeaf";

const create = (q: Quality) => createNigellaLeaf(q);

const pigment: BladePigment = {
  color: "#4a7740",
  underside: "#6c925c",
  vein: "#88ab6e",
  roughness: 0.68,
  venation: "pinnate",
};

export function NigellaLeaf({ quality }: { quality: Quality }) {
  return (
    <BotanicalBlade
      type="nigella"
      quality={quality}
      create={create}
      pigment={pigment}
    />
  );
}
