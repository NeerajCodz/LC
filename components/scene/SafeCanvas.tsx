"use client";

import { Canvas, useThree, type CanvasProps } from "@react-three/fiber";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { leaseTissueTextures } from "@/lib/three/tissue-textures";
import { SceneBoundary } from "./SceneBoundary";
import {
  retryWebGL2,
  useWebGL2Support,
  WebGLUnavailable,
} from "./WebGLSupport";

function RendererLifetime({ onContextLost }: { onContextLost: () => void }) {
  const renderer = useThree((state) => state.gl);
  useLayoutEffect(() => {
    // Canvas also accepts custom non-WebGL renderers.
    if (!("isWebGLRenderer" in renderer) || renderer.isWebGLRenderer !== true)
      return;

    const release = leaseTissueTextures(renderer);
    const canvas = renderer.domElement;
    const handleContextLoss = (event: Event) => {
      event.preventDefault();
      onContextLost();
    };
    canvas.addEventListener("webglcontextlost", handleContextLoss);
    if (renderer.getContext().isContextLost()) onContextLost();

    return () => {
      canvas.removeEventListener("webglcontextlost", handleContextLoss);
      release();
    };
  }, [renderer, onContextLost]);

  return null;
}

/**
 * Only mounts R3F after a WebGL 2 context succeeds. Software WebGL remains valid;
 * unavailable or lost contexts become DOM content instead of rejected Canvas setup.
 */
export function SafeCanvas({
  unavailableFallback,
  onUnavailable,
  children,
  ...props
}: CanvasProps & {
  unavailableFallback?: ReactNode;
  onUnavailable?: () => void;
}) {
  const available = useWebGL2Support();
  const [contextLost, setContextLost] = useState(false);
  const unavailableNotified = useRef(false);
  const unavailable =
    available === false || (available === true && contextLost);
  const handleContextLoss = useCallback(() => setContextLost(true), []);

  useEffect(() => {
    if (!unavailable) {
      unavailableNotified.current = false;
    } else if (!unavailableNotified.current) {
      unavailableNotified.current = true;
      onUnavailable?.();
    }
  }, [unavailable, onUnavailable]);

  if (available === null) return null;

  function retryContext() {
    setContextLost(false);
    if (available === false) retryWebGL2();
  }

  const fallback =
    unavailableFallback === undefined ? (
      <WebGLUnavailable onRetry={contextLost ? retryContext : undefined} />
    ) : (
      unavailableFallback
    );
  if (unavailable) return fallback;

  return (
    <SceneBoundary fallback={fallback}>
      <Canvas {...props}>
        <RendererLifetime onContextLost={handleContextLoss} />
        {children}
      </Canvas>
    </SceneBoundary>
  );
}
