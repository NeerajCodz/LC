import {
  EffectComposer,
  N8AO,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useTheme } from "@/hooks/useTheme";
export function PostProcessing() {
  const { theme } = useTheme();
  return (
    <EffectComposer multisampling={4}>
      <N8AO
        aoRadius={0.14}
        distanceFalloff={1}
        intensity={0.75}
        quality="high"
      />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.25} darkness={theme === "white" ? 0.04 : 0.17} />
    </EffectComposer>
  );
}
