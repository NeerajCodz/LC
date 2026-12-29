"use client";

import { RoseStudy, type RoseStudyProps } from "@lc/react/rose";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import {
  Component,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

type Bloom = NonNullable<RoseStudyProps["bloom"]>;

// The SDK-002 installed React witness frames all three poses with this camera.
const cameraOptions = {
  position: [0.29, 0.29, 0.41] as [number, number, number],
  fov: 38,
  near: 0.02,
  far: 4,
};

function RoseUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div style={{ padding: "1rem" }}>
      <p role="status" style={{ margin: "0 0 0.75rem" }}>
        The 3D rose study is unavailable. A working WebGL 2 renderer is
        required.
      </p>
      <button
        type="button"
        onClick={onRetry}
        style={{ font: "inherit", padding: "0.45rem 0.6rem" }}
      >
        Try 3D again
      </button>
    </div>
  );
}

// The workspace Fiber patch forwards async Canvas startup errors here as well.
class CanvasBoundary extends Component<{
  children: ReactNode;
  onUnavailable: () => void;
}> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onUnavailable();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function RoseScene({
  bloom,
  onReady,
  onUnavailable,
}: {
  bloom: Bloom;
  onReady: () => void;
  onUnavailable: () => void;
}) {
  const renderer = useThree((state) => state.gl);
  const drewFrame = useRef(false);

  useLayoutEffect(() => {
    const canvas = renderer.domElement;

    function handleContextLoss(event: Event) {
      event.preventDefault();
      onUnavailable();
    }

    canvas.addEventListener("webglcontextlost", handleContextLoss);
    if (renderer.getContext().isContextLost()) onUnavailable();
    return () =>
      canvas.removeEventListener("webglcontextlost", handleContextLoss);
  }, [renderer, onUnavailable]);

  // RoseStudy invalidates on pose changes. Own the demand draw to report its
  // first frame and contain exceptions outside React's error boundaries.
  useFrame(({ gl, scene, camera }) => {
    try {
      gl.render(scene, camera);
    } catch (error) {
      console.warn("The Rose study renderer could not draw a frame.", error);
      onUnavailable();
      return;
    }

    if (!drewFrame.current) {
      drewFrame.current = true;
      onReady();
    }
  }, 1);

  return (
    <>
      <color attach="background" args={["#eee9e4"]} />
      <hemisphereLight args={["#fff6ea", "#ada9a1", 2]} />
      <directionalLight position={[0.25, 0.6, 0.45]} intensity={2.5} />
      <RoseStudy seed={1234} bloom={bloom} />
    </>
  );
}

type CanvasStatus = "pending" | "ready" | "unavailable";

function SafeCanvas({ bloom }: { bloom: Bloom }) {
  const [{ epoch, status }, setAttempt] = useState<{
    epoch: number;
    status: CanvasStatus;
  }>({ epoch: 0, status: "pending" });

  const markReady = useCallback(() => {
    setAttempt((current) =>
      current.epoch === epoch && current.status === "pending"
        ? { epoch, status: "ready" }
        : current,
    );
  }, [epoch]);

  const markUnavailable = useCallback(() => {
    setAttempt((current) =>
      current.epoch === epoch && current.status !== "unavailable"
        ? { epoch, status: "unavailable" }
        : current,
    );
  }, [epoch]);

  const configureCanvas = useCallback(
    ({ camera, gl }: RootState) => {
      camera.lookAt(0, 0.145, 0);
      gl.domElement.setAttribute("role", "img");
      gl.domElement.setAttribute("aria-label", "3D rose study");

      // Each attempt owns a fresh renderer and disposes it with its Canvas.
      const { debug } = gl;
      const previousShaderError = debug.onShaderError;
      debug.onShaderError = (context, program, vertex, fragment) => {
        markUnavailable();
        if (previousShaderError) {
          previousShaderError.call(debug, context, program, vertex, fragment);
        } else {
          console.warn("The Rose study shader program could not link.");
        }
      };
    },
    [markUnavailable],
  );

  function retry() {
    setAttempt((current) => ({ epoch: current.epoch + 1, status: "pending" }));
  }

  return (
    <div
      style={{
        position: "relative",
        aspectRatio: "4 / 3",
        marginBlockStart: "1rem",
        overflow: "hidden",
        border: "1px solid #b1a39b",
        borderRadius: "0.5rem",
        background: "#eee9e4",
      }}
    >
      {status === "unavailable" ? (
        <RoseUnavailable onRetry={retry} />
      ) : (
        <CanvasBoundary key={epoch} onUnavailable={markUnavailable}>
          <Canvas
            camera={cameraOptions}
            dpr={1}
            frameloop="demand"
            onCreated={configureCanvas}
          >
            <RoseScene
              bloom={bloom}
              onReady={markReady}
              onUnavailable={markUnavailable}
            />
          </Canvas>
        </CanvasBoundary>
      )}
      {status === "pending" ? (
        <p
          role="status"
          style={{ position: "absolute", inset: "1rem", margin: 0 }}
        >
          Preparing the 3D rose study…
        </p>
      ) : null}
    </div>
  );
}

export function RoseStudyCanvas() {
  const [bloom, setBloom] = useState<Bloom>(0);

  return (
    <>
      <label style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
        Bloom stage
        <select
          value={bloom}
          onChange={(event) =>
            setBloom(Number(event.currentTarget.value) as Bloom)
          }
          style={{ font: "inherit", padding: "0.45rem 0.6rem" }}
        >
          <option value={0}>Bud</option>
          <option value={0.5}>Half-open</option>
          <option value={1}>Open</option>
        </select>
      </label>
      <SafeCanvas bloom={bloom} />
    </>
  );
}
