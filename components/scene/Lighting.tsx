import { useRef } from "react";
import type { SpotLight } from "three";
import { useActiveFrame } from "@/hooks/useActiveFrame";
import { damp } from "@/lib/three/easing";

export function Lighting({
  shadows = true,
  extent = 4,
  followCursor = true,
}: {
  shadows?: boolean;
  extent?: number;
  followCursor?: boolean;
}) {
  return (
    <>
      <ambientLight intensity={0.21} color="#f4f6f3" />
      <directionalLight
        position={[-3.5, 5, 4]}
        intensity={2.8}
        color="#fffaf5"
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-intensity={0.55}
        shadow-radius={5}
        shadow-bias={-0.00006}
        shadow-normalBias={0.012}
        shadow-camera-near={0.5}
        shadow-camera-far={18}
        shadow-camera-left={-extent}
        shadow-camera-right={extent}
        shadow-camera-top={extent}
        shadow-camera-bottom={-extent}
      />
      <directionalLight
        position={[3, 1.5, 1]}
        intensity={0.72}
        color="#eef5ff"
      />
      <directionalLight
        position={[1, 3.2, -4]}
        intensity={0.85}
        color="#fff4e7"
      />
      <CursorLight extent={extent} enabled={followCursor} />
    </>
  );
}

function CursorLight({
  extent,
  enabled,
}: {
  extent: number;
  enabled: boolean;
}) {
  const light = useRef<SpotLight>(null);
  useActiveFrame(({ pointer }, dt) => {
    if (!enabled || !light.current) return;
    const range = Math.min(extent, 4);
    const x = pointer.x * range;
    const y = 2.5 + pointer.y * range * 0.65;
    light.current.position.x = damp(light.current.position.x, x, 7, dt);
    light.current.position.y = damp(light.current.position.y, y, 7, dt);
    light.current.target.position.x = light.current.position.x;
    light.current.target.position.y = light.current.position.y;
    light.current.target.updateMatrixWorld();
  });
  return (
    <spotLight
      ref={light}
      position={[1, 4, 4]}
      intensity={11}
      angle={0.65}
      penumbra={1}
      color="#fff7ec"
    />
  );
}
