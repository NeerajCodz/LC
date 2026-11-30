import { useEffect, useMemo } from "react";
import type { Quality } from "@/lib/flowers/types";
import { specimenOrganGeometry } from "@/lib/three/specimenModel";
import { joinOrgans } from "@/lib/three/floralOrgans";
import { BotanicalBlade, type BladePigment } from "../BotanicalBlade";
import { OrganicPart } from "../FloralParts";
import {
  BORAGE_LEAF_FACE_ROTATION,
  BORAGE_PETIOLE,
  borageLeafHairs,
  createBorageLeaf,
} from "./borageLeaf";

const pigment: BladePigment = {
  color: "#4a6f3d",
  underside: "#789464",
  vein: "#94aa73",
  roughness: 0.84,
  undersideRoughness: 0.9,
  venation: "pinnate",
  pubescence: 0.65,
};

export function BorageLeaf({ quality }: { quality: Quality }) {
  const hairs = useMemo(
    () =>
      joinOrgans(
        borageLeafHairs(quality).map((organ) =>
          specimenOrganGeometry(
            organ,
            quality === "high" || quality === "ultra" ? "low" : "overview",
          ),
        ),
      ),
    [quality],
  );
  useEffect(() => () => hairs.dispose(), [hairs]);

  return (
    <group rotation={BORAGE_LEAF_FACE_ROTATION}>
      <BotanicalBlade
        type="borage"
        quality={quality}
        create={createBorageLeaf}
        pigment={pigment}
      />
      <OrganicPart
        quality={quality}
        points={BORAGE_PETIOLE.points}
        radius={BORAGE_PETIOLE.radius}
        endRadius={BORAGE_PETIOLE.endRadius}
        color={BORAGE_PETIOLE.color}
      />
      <mesh
        geometry={hairs}
        onUpdate={(mesh) => mesh.updateMorphTargets()}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial vertexColors roughness={0.86} />
      </mesh>
    </group>
  );
}
