import { useEffect, useMemo } from "react";
import { MeshStandardMaterial } from "three";
import type { Quality } from "@/lib/flowers/types";
import { joinOrgans } from "@/lib/three/floralOrgans";
import { createOrganicTube } from "@/lib/three/organicTube";
import { BotanicalBlade, type BladePigment } from "../BotanicalBlade";
import {
  JADE_VINE_LATERAL_PETIOLULES,
  JADE_VINE_LEAF_POSES,
  JADE_VINE_PETIOLE,
  JADE_VINE_TERMINAL_PETIOLULE,
  createJadeVineLeaflet,
} from "./jadeVineLeaf";

const pigment: BladePigment = {
  color: "#2c6138",
  underside: "#628c5c",
  vein: "#78a666",
  roughness: 0.34,
  undersideRoughness: 0.56,
  venation: "pinnate",
};

export function JadeVineLeaf({ quality }: { quality: Quality }) {
  const stalks = useMemo(() => {
    const segments = quality === "overview" || quality === "low" ? 10 : 20;
    const sides = quality === "overview" || quality === "low" ? 6 : 10;
    return joinOrgans(
      [
        JADE_VINE_PETIOLE,
        JADE_VINE_TERMINAL_PETIOLULE,
        ...JADE_VINE_LATERAL_PETIOLULES,
      ].map((organ) =>
        createOrganicTube({
          points: organ.points,
          radius: organ.radius,
          endRadius: organ.endRadius,
          color: organ.color,
          tipColor: organ.tipColor,
          segments,
          sides,
          grain: 0.015,
        }),
      ),
    );
  }, [quality]);
  const stalkMaterial = useMemo(
    () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.68 }),
    [],
  );
  useEffect(() => () => stalks.dispose(), [stalks]);
  useEffect(() => () => stalkMaterial.dispose(), [stalkMaterial]);

  return (
    <group dispose={null}>
      <mesh geometry={stalks} material={stalkMaterial} castShadow receiveShadow />
      <BotanicalBlade
        type="jade-vine"
        quality={quality}
        create={createJadeVineLeaflet}
        pigment={pigment}
        poses={JADE_VINE_LEAF_POSES}
      />
    </group>
  );
}
