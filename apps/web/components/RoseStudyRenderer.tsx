import { RoseStudy, type RoseStudyProps } from "@lc/react/rose";
import {
  Canvas,
  useFrame,
  useThree,
  type GLProps,
  type RootState,
} from "@react-three/fiber";
import {
  Component,
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  controlStyle,
  statusSurfaceStyle,
  studioBackground,
  unavailableStyle,
} from "./roseStudyStyles";

export type StudyView = {
  bloom: NonNullable<RoseStudyProps["bloom"]>;
  closeUp: boolean;
};
export const initialView: StudyView = { bloom: 0, closeUp: false };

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

const canvasStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  borderRadius: "inherit",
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
  canDraw,
  failed,
  onReady,
  onUnavailable,
}: {
  view: StudyView;
  visible: boolean;
  canDraw: () => boolean;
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

  // Own the draw to report readiness and catch errors outside React. Also
  // block queued frames before React commits the pause.
  useFrame(({ gl, scene, camera }) => {
    if (failed.current || !visible || !canDraw()) return;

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
      <color attach="background" args={[studioBackground]} />
      <hemisphereLight args={["#fff6ea", "#ada9a1", 2]} />
      <directionalLight position={[0.25, 0.6, 0.45]} intensity={2.5} />
      <RoseStudy seed={1234} bloom={bloom} />
    </>
  );
}

type CanvasStatus = "pending" | "ready" | "unavailable";

export const SafeCanvas = memo(function SafeCanvas({
  view,
  visible,
  canDraw,
  onRetry,
  canvasLabel = "3D rose study",
  gl,
}: {
  view: StudyView | null;
  visible: boolean;
  canDraw: () => boolean;
  onRetry: () => void;
  canvasLabel?: string;
  gl?: GLProps;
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
      gl.domElement.setAttribute("aria-label", canvasLabel);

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
    [canvasLabel, markUnavailable],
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
            gl={gl}
            onCreated={configureCanvas}
            style={canvasStyle}
          >
            <RoseScene
              view={view}
              visible={visible}
              canDraw={canDraw}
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
