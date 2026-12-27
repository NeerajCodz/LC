import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { prepareTissueAtlas } from "@/lib/gpu/tissue-atlas";

/** The optional WebGPU bake never delays Canvas mounting or flower animation. */
export function SurfaceDetail() {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const { dataset } = gl.domElement;
    dataset.surfaceDetail ??= "webgl";

    let mounted = true;
    void prepareTissueAtlas().then((backend) => {
      if (!mounted || backend !== "vgpu" || dataset.surfaceDetail === backend)
        return;
      dataset.surfaceDetail = backend;
      invalidate();
    });
    return () => {
      mounted = false;
    };
  }, [gl, invalidate]);
  return null;
}
