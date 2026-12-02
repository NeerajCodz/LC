import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from "react";
import { useActiveFrame as useFrame } from "@/hooks/useActiveFrame";
import { Color, DynamicDrawUsage, InstancedMesh, Mesh, Object3D } from "three";
import type { FlowerType, PetalLayer, Quality } from "@/lib/flowers/types";
import { createPetalGeometry } from "@/lib/three/geometry";
import { createPetalMaterial } from "@/lib/three/materials";
import { seededRandom } from "@/lib/three/noise";
import { petalOpenness } from "@/lib/three/easing";
import type { PetalPalette } from "@/lib/flowers/palettes";
import {
  PETAL_WIND_X,
  PETAL_WIND_Z,
  petalAirResponse,
  petalWindEnvelope,
  type PlantMotion,
} from "@/lib/flowers/wind";

interface Props {
  flowerType: FlowerType;
  layer: PetalLayer;
  color: string;
  palette?: PetalPalette;
  layerDepth: number;
  seed: number;
  quality: Quality;
  bloom: RefObject<number>;
  time: RefObject<number>;
  wind: number;
  motion: RefObject<PlantMotion>;
  roughness: number;
  sheen: number;
  pulse: RefObject<number>;
  cursor: RefObject<number>;
  interaction: RefObject<{
    angle: number;
    proximity: number;
    velocity: number;
  }>;
}
export function PetalWhorl({
  flowerType,
  layer,
  color,
  palette,
  layerDepth,
  seed,
  quality,
  bloom,
  time,
  wind,
  motion,
  roughness,
  sheen,
  pulse,
  cursor,
  interaction,
}: Props) {
  const mesh = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const geometry = useMemo(
    () => createPetalGeometry(layer.profile, seed, quality),
    [layer.profile, seed, quality],
  );
  const material = useMemo(
    () =>
      createPetalMaterial(
        layer.color ?? color,
        roughness,
        sheen,
        layer.profile.spots,
        layer.color ? undefined : palette,
        layerDepth,
        { type: flowerType },
      ),
    [
      layer.color,
      color,
      roughness,
      sheen,
      layer.profile.spots,
      palette,
      layerDepth,
      flowerType,
    ],
  );
  const morph = useMemo(
    () => new Mesh(geometry, material),
    [geometry, material],
  );
  const petals = useMemo(() => {
    const random = seededRandom(seed);
    return Array.from({ length: layer.count }, (_, i) => ({
      theta:
        (i / layer.count) * Math.PI * 2 +
        (layer.offset ?? 0) +
        (random() - 0.5) * 0.12,
      length: 1 + (random() - 0.5) * (layer.variation ?? 0.15),
      width: 0.94 + random() * 0.12,
      tilt: (random() - 0.5) * 0.12,
      twist: (random() - 0.5) * 0.17,
      shade: 0.88 + random() * 0.19,
      phase: random() * 6.28,
    }));
  }, [layer, seed]);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    mesh.current.instanceMatrix.setUsage(DynamicDrawUsage);
    const tint = new Color();
    petals.forEach((p, i) => {
      mesh.current!.setColorAt(i, tint.setRGB(p.shade, p.shade, p.shade));
      morph.morphTargetInfluences![0] = 1;
      mesh.current!.setMorphAt(i, morph);
    });
    if (mesh.current.instanceColor)
      mesh.current.instanceColor.needsUpdate = true;
  }, [petals, morph]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  const airResponse = petalAirResponse(layer.profile.thickness);
  useFrame(() => {
    if (!mesh.current) return;
    petals.forEach((p, i) => {
      const open = petalOpenness(bloom.current, layer.delay ?? 0, p.phase);
      const radialX = Math.sin(p.theta),
        radialZ = Math.cos(p.theta);
      const facing = PETAL_WIND_X * radialX + PETAL_WIND_Z * radialZ;
      const flutter =
        petalWindEnvelope(
          time.current,
          layer.radius * radialX,
          layer.height,
          layer.radius * radialZ,
        ) *
        facing *
        Math.abs(facing) *
        0.019 *
        wind *
        airResponse *
        open *
        (1 + motion.current.air);
      const contact =
        Math.max(0, Math.cos(p.theta - motion.current.contactAngle)) *
        motion.current.contact *
        open;
      const response =
        Math.max(0, Math.cos(p.theta - cursor.current)) *
        0.055 *
        interaction.current.proximity *
        open;
      dummy.position.set(
        radialX * layer.radius * (0.3 + 0.7 * open),
        layer.height * (0.55 + 0.45 * open),
        radialZ * layer.radius * (0.3 + 0.7 * open),
      );
      dummy.rotation.set(0, p.theta, 0);
      dummy.rotateX(
        -0.12 +
          (layer.angle + 0.12 + p.tilt) * open +
          flutter +
          response -
          contact * 0.09 +
          pulse.current * 0.075 * open,
      );
      dummy.rotateZ(p.twist * (0.2 + 0.8 * open));
      dummy.scale.set(
        p.width * (0.6 + 0.4 * open),
        p.length * (0.9 + 0.1 * open) * (1 - contact * 0.035),
        0.65 + 0.35 * open,
      );
      dummy.updateMatrix();
      mesh.current!.setMatrixAt(i, dummy.matrix);
      morph.morphTargetInfluences![0] = 1 - open + open * p.tilt * 0.12;
      mesh.current!.setMorphAt(i, morph);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.morphTexture) mesh.current.morphTexture.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, layer.count]}
      castShadow
      receiveShadow={quality !== "overview" && quality !== "low"}
      frustumCulled={false}
    />
  );
}
