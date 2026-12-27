import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import {
  acquireStudioEnvironment,
  type FilteredStudio,
} from "@/lib/three/studio-environment";

export function Environment() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const previous = scene.environment,
      previousIntensity = scene.environmentIntensity;
    const lease = acquireStudioEnvironment(gl);
    let mounted = true;
    let installed: typeof previous = null;
    let upgradeFrame: number | undefined;

    function apply({ target, backend }: FilteredStudio) {
      installed = target.texture;
      scene.environment = installed;
      scene.environmentIntensity = 0.46;
      gl.domElement.dataset.lightingBackend = backend;
      invalidate();
    }

    void lease.ready.then(
      (studio) => {
        if (!mounted || !studio || gl.getContext().isContextLost()) return;
        apply(studio);
        // Give the renderer a chance to draw the CPU environment before a cached upgrade.
        upgradeFrame = requestAnimationFrame(() => {
          upgradeFrame = undefined;
          if (scene.environment !== installed) return;
          lease.onUpgrade((upgrade) => {
            if (scene.environment === installed) apply(upgrade);
          });
        });
      },
      (error) => {
        if (mounted)
          console.error("Studio environment could not be prepared", error);
      },
    );
    return () => {
      mounted = false;
      if (upgradeFrame !== undefined) cancelAnimationFrame(upgradeFrame);
      if (installed && scene.environment === installed) {
        scene.environment = previous;
        scene.environmentIntensity = previousIntensity;
        invalidate();
      }
      lease.release();
    };
  }, [gl, scene, invalidate]);
  return null;
}
