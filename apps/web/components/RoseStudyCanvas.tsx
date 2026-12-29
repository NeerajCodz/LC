"use client";

import { RoseStudy, type RoseStudyProps } from "@lc/react/rose";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import {
  Component,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

type Bloom = NonNullable<RoseStudyProps["bloom"]>;
type StudyView = { bloom: Bloom; closeUp: boolean };
type StudyState = {
  controls: StudyView;
  // Null until this attempt is first in view, then retained while offscreen.
  sceneView: StudyView | null;
  visible: boolean;
  epoch: number;
};
const initialView: StudyView = { bloom: 0, closeUp: false };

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

const studioStyle: CSSProperties = {
  marginBlockStart: "1rem",
  border: "1px solid var(--lc-line)",
  borderRadius: "0.5rem",
  background: "#eee9e4",
  position: "relative",
  aspectRatio: "4 / 3",
};
const canvasStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  borderRadius: "inherit",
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
  view: { bloom, closeUp },
  visible,
  intersecting,
  failed,
  onReady,
  onUnavailable,
}: {
  view: StudyView;
  visible: boolean;
  intersecting: RefObject<boolean>;
  failed: RefObject<boolean>;
  onReady: () => void;
  onUnavailable: () => void;
}) {
  const renderer = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const drewFrame = useRef(false);

  useLayoutEffect(() => {
    if (!visible) return;
    const { position, target } = closeUp ? closeUpView : fullView;
    camera.position.set(...position);
    camera.lookAt(...target);
    invalidate();
  }, [camera, closeUp, invalidate, visible]);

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

  // Own the draw to report readiness and catch errors outside React. The
  // observer ref also blocks queued frames before React commits the pause.
  useFrame(({ gl, scene, camera }) => {
    if (failed.current || !visible || !intersecting.current) return;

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

const SafeCanvas = memo(function SafeCanvas({
  view,
  visible,
  intersecting,
  onRetry,
}: {
  view: StudyView | null;
  visible: boolean;
  intersecting: RefObject<boolean>;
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

  if (status === "unavailable") return <RoseUnavailable onRetry={onRetry} />;

  return (
    <>
      {view ? (
        <CanvasBoundary onUnavailable={markUnavailable}>
          <Canvas
            camera={cameraOptions}
            dpr={1}
            frameloop={visible ? "demand" : "never"}
            onCreated={configureCanvas}
            style={canvasStyle}
          >
            <RoseScene
              view={view}
              visible={visible}
              intersecting={intersecting}
              failed={failed}
              onReady={markReady}
              onUnavailable={markUnavailable}
            />
          </Canvas>
        </CanvasBoundary>
      ) : null}
      {status === "pending" ? (
        <p role="status" style={pendingStyle}>
          Preparing the 3D rose study…
        </p>
      ) : null}
    </>
  );
});

export function RoseStudyCanvas() {
  const frame = useRef<HTMLDivElement>(null);
  const intersecting = useRef(false);
  const [{ controls, sceneView, visible, epoch }, setStudy] =
    useState<StudyState>({
      controls: initialView,
      sceneView: null,
      visible: false,
      epoch: 0,
    });

  useEffect(() => {
    const node = frame.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        const visible =
          entry.isIntersecting &&
          entry.intersectionRect.width > 0 &&
          entry.intersectionRect.height > 0;
        if (visible === intersecting.current) return;
        intersecting.current = visible;
        setStudy((current) => ({
          ...current,
          visible,
          sceneView: visible ? current.controls : current.sceneView,
        }));
      },
      // Edge contact can report isIntersecting at zero area. Also observe the
      // transition from touching the edge to a positive intersection.
      { threshold: [0, Number.EPSILON] },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function updateControls(update: (current: StudyView) => StudyView) {
    const inView = intersecting.current;
    setStudy((current) => {
      const controls = update(current.controls);
      return {
        ...current,
        controls,
        // Keep the last applied SDK pose until the viewer is back on screen.
        sceneView: inView && current.visible ? controls : current.sceneView,
      };
    });
  }

  const retry = useCallback(() => {
    const inView = intersecting.current;
    setStudy((current) => ({
      ...current,
      epoch: current.epoch + 1,
      sceneView: inView && current.visible ? current.controls : null,
    }));
  }, []);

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
            value={controls.bloom}
            onChange={(event) => {
              const bloom = Number(event.currentTarget.value) as Bloom;
              updateControls((current) => ({ ...current, bloom }));
            }}
            style={controlStyle}
          >
            <option value={0}>Bud</option>
            <option value={0.5}>Half-open</option>
            <option value={1}>Open</option>
          </select>
        </label>
        <button
          type="button"
          aria-pressed={controls.closeUp}
          onClick={() =>
            updateControls((current) => ({
              ...current,
              closeUp: !current.closeUp,
            }))
          }
          style={
            controls.closeUp ? pressedCloseUpControlStyle : closeUpControlStyle
          }
        >
          Rose close-up
        </button>
      </div>
      <div ref={frame} data-rose-study-frame="" style={studioStyle}>
        <SafeCanvas
          key={epoch}
          view={sceneView}
          visible={visible}
          intersecting={intersecting}
          onRetry={retry}
        />
      </div>
    </>
  );
}
