import type { GLProps } from "@react-three/fiber";
import { useCallback, useState } from "react";
import { WebGLRenderer } from "three";
import { initialView, SafeCanvas } from "./RoseStudyRenderer";

type RendererAdmission = (start: () => void, cancel: () => void) => void;

function makeVisibleRenderer(runWhenVisible: RendererAdmission): GLProps {
  let renderer: Promise<WebGLRenderer> | undefined;
  return (options) => {
    // Fiber can configure more than once before it receives a renderer. Share
    // one promise per attempt, including cancellation, without changing its defaults.
    // The executor also works on browsers predating Promise.withResolvers.
    return (renderer ??= new Promise<WebGLRenderer>((resolve, reject) => {
      runWhenVisible(
        () => {
          try {
            resolve(
              new WebGLRenderer({
                ...options,
                canvas: options.canvas as HTMLCanvasElement,
              }),
            );
          } catch (error) {
            reject(error);
          }
        },
        () =>
          reject(new DOMException("The Rose preview was removed.", "AbortError")),
      );
    }));
  };
}

export function RosePreviewCanvas({
  visible,
  canDraw,
  runWhenVisible,
}: {
  visible: boolean;
  canDraw: () => boolean;
  runWhenVisible: RendererAdmission;
}) {
  const [{ epoch, gl }, setAttempt] = useState(() => ({
    epoch: 0,
    gl: makeVisibleRenderer(runWhenVisible),
  }));
  const retry = useCallback(() => {
    setAttempt(({ epoch }) => ({
      epoch: epoch + 1,
      gl: makeVisibleRenderer(runWhenVisible),
    }));
  }, [runWhenVisible]);

  return (
    <SafeCanvas
      key={epoch}
      view={initialView}
      visible={visible}
      canDraw={canDraw}
      onRetry={retry}
      canvasLabel="3D rose preview"
      gl={gl}
    />
  );
}
