"use client";

import { RoseStudy, type RoseStudyProps } from "@lc/react/rose";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import {
  Component,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

type Bloom = NonNullable<RoseStudyProps["bloom"]>;

// Preserve the original full-specimen framing from the SDK-002 React witness.
const fullView = {
  position: [0.29, 0.29, 0.41] as [number, number, number],
  target: [0, 0.145, 0] as [number, number, number],
};
// At 4:3, the fixed close-up keeps the crown within the frame at every stage.
const closeUpView: typeof fullView = {
  position: [0.076, 0.31, 0.114],
  target: [0.004, 0.245, 0.013],
};
const cameraOptions = {
  position: fullView.position,
  fov: 38,
  near: 0.02,
  far: 4,
};

const studioFrameStyle = {
  marginBlockStart: "1rem",
  border: "1px solid var(--lc-line)",
  borderRadius: "0.5rem",
  background: "#eee9e4",
};
const studioStyle: CSSProperties = {
  ...studioFrameStyle,
  position: "relative",
  aspectRatio: "4 / 3",
  overflow: "hidden",
};
const statusSurfaceStyle = {
  background: "var(--lc-panel)",
  color: "var(--lc-ink)",
  borderRadius: "0.25rem",
};
const unavailableStyle = {
  ...statusSurfaceStyle,
  margin: "1rem",
  padding: "1rem",
};
const pendingStyle: CSSProperties = {
  ...statusSurfaceStyle,
  position: "absolute",
  insetBlockStart: "1rem",
  insetInlineStart: "1rem",
  margin: 0,
  marginInlineEnd: "1rem",
  padding: "0.5rem 0.75rem",
  pointerEvents: "none",
};
const controlStyle = {
  background: "var(--lc-panel)",
  border: "1px solid var(--lc-muted)",
  borderRadius: "0.25rem",
  color: "inherit",
  font: "inherit",
  padding: "0.45rem 0.6rem",
};
const closeUpControlStyle: CSSProperties = {
  ...controlStyle,
  minBlockSize: 44,
  cursor: "pointer",
  touchAction: "manipulation",
};
const pressedCloseUpControlStyle: CSSProperties = {
  ...closeUpControlStyle,
  background: "var(--lc-ink)",
  color: "var(--lc-bg)",
  borderColor: "var(--lc-ink)",
};

function RoseUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div style={unavailableStyle}>
      <p role="status" style={{ margin: "0 0 0.75rem" }}>
        The 3D rose study is unavailable. A working WebGL 2 renderer is
        required.
      </p>
      <button type="button" onClick={onRetry} style={controlStyle}>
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
  closeUp,
  failed,
  onReady,
  onUnavailable,
}: {
  bloom: Bloom;
  closeUp: boolean;
  failed: RefObject<boolean>;
  onReady: () => void;
  onUnavailable: () => void;
}) {
  const renderer = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const drewFrame = useRef(false);

  useLayoutEffect(() => {
    const { position, target } = closeUp ? closeUpView : fullView;
    camera.position.set(...position);
    camera.lookAt(...target);
    invalidate();
  }, [camera, closeUp, invalidate]);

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
    if (failed.current) return;

    try {
      gl.render(scene, camera);
    } catch (error) {
      onUnavailable();
      console.warn("The Rose study renderer could not draw a frame.", error);
      return;
    }

    // Three can report a shader link failure without throwing from render.
    if (failed.current) return;

    const canvas = gl.domElement;
    if (
      !drewFrame.current &&
      gl.info.render.triangles > 0 &&
      canvas.isConnected &&
      canvas.width > 0 &&
      canvas.height > 0
    ) {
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

function SafeCanvas({
  bloom,
  closeUp,
  onRetry,
}: {
  bloom: Bloom;
  closeUp: boolean;
  onRetry: () => void;
}) {
  const [status, setStatus] = useState<CanvasStatus>("pending");
  const failed = useRef(false);

  const markReady = useCallback(() => {
    if (failed.current) return;
    setStatus((current) => (current === "pending" ? "ready" : current));
  }, []);

  const markUnavailable = useCallback(() => {
    if (failed.current) return;
    failed.current = true;
    setStatus("unavailable");
  }, []);

  const configureCanvas = useCallback(
    ({ gl }: RootState) => {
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
          console.warn("The Rose study shader program could not link.", {
            program: context.getProgramInfoLog(program),
            vertex: context.getShaderInfoLog(vertex),
            fragment: context.getShaderInfoLog(fragment),
          });
        }
      };
    },
    [markUnavailable],
  );

  const unavailable = status === "unavailable";
  return (
    <div style={unavailable ? studioFrameStyle : studioStyle}>
      {unavailable ? (
        <RoseUnavailable onRetry={onRetry} />
      ) : (
        <CanvasBoundary onUnavailable={markUnavailable}>
          <Canvas
            camera={cameraOptions}
            dpr={1}
            frameloop="demand"
            onCreated={configureCanvas}
          >
            <RoseScene
              bloom={bloom}
              closeUp={closeUp}
              failed={failed}
              onReady={markReady}
              onUnavailable={markUnavailable}
            />
          </Canvas>
        </CanvasBoundary>
      )}
      {status === "pending" ? (
        <p role="status" style={pendingStyle}>
          Preparing the 3D rose study…
        </p>
      ) : null}
    </div>
  );
}

export function RoseStudyCanvas() {
  const [bloom, setBloom] = useState<Bloom>(0);
  const [closeUp, setCloseUp] = useState(false);
  const [epoch, setEpoch] = useState(0);

  return (
    <>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "0.75rem",
        }}
      >
        <label style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          Bloom stage
          <select
            value={bloom}
            onChange={(event) =>
              setBloom(Number(event.currentTarget.value) as Bloom)
            }
            style={controlStyle}
          >
            <option value={0}>Bud</option>
            <option value={0.5}>Half-open</option>
            <option value={1}>Open</option>
          </select>
        </label>
        <button
          type="button"
          aria-pressed={closeUp}
          onClick={() => setCloseUp((pressed) => !pressed)}
          style={closeUp ? pressedCloseUpControlStyle : closeUpControlStyle}
        >
          Rose close-up
        </button>
      </div>
      <SafeCanvas
        key={epoch}
        bloom={bloom}
        closeUp={closeUp}
        onRetry={() => setEpoch((current) => current + 1)}
      />
    </>
  );
}
