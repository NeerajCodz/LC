"use client";

import { RoseStudy, type RoseOrganView } from "@lc/react/rose";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import {
  Component,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Vector4, type Camera, type Scene, type WebGLRenderer } from "three";
import {
  createRoseInspectionCameras,
  fitRoseContext,
  fitRoseLeaf,
} from "./rose-organ-camera";
import styles from "./RoseOrganInspection.module.css";

type Bloom = RoseOrganView["bloom"];
type PaneRef = RefObject<HTMLDivElement | null>;
type PoseRequest = Readonly<{ bloom: Bloom }>;
type PaintedPose = { request: PoseRequest; view: RoseOrganView };

const stages = [
  { bloom: 0, label: "Bud" },
  { bloom: 0.5, label: "Half-open" },
  { bloom: 1, label: "Open" },
] as const;
const pixelRatio: [number, number] = [1, 2];
const resizeOptions = { scroll: false };
const canvasStyle = { pointerEvents: "none" } as const;

// Fiber forwards asynchronous Canvas startup failures to the React boundary.
class InspectionBoundary extends Component<{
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

function measureViewport(
  pane: HTMLDivElement,
  canvas: HTMLCanvasElement,
  surface: DOMRect,
  dpr: number,
  target: Vector4,
) {
  const rect = pane.getBoundingClientRect();
  // The panes and canvas scroll together. Only the offsets *within* the
  // canvas matter. Commit new viewport sizes after the canvas has resized.
  if (
    rect.left < surface.left - 1 ||
    rect.right > surface.right + 1 ||
    rect.top < surface.top - 1 ||
    rect.bottom > surface.bottom + 1
  ) {
    return false;
  }

  const xScale = canvas.width / surface.width;
  const yScale = canvas.height / surface.height;
  const left = Math.max(0, Math.round((rect.left - surface.left) * xScale));
  const right = Math.min(
    canvas.width,
    Math.round((rect.right - surface.left) * xScale),
  );
  const bottom = Math.max(
    0,
    Math.round((surface.bottom - rect.bottom) * yScale),
  );
  const top = Math.min(
    canvas.height,
    Math.round((surface.bottom - rect.top) * yScale),
  );
  if (right <= left || top <= bottom) return false;
  // Three takes logical units. Round the physical edges, not the widths, so
  // adjacent CSS edges remain aligned at fractional device pixel ratios.
  target.set(left / dpr, bottom / dpr, (right - left) / dpr, (top - bottom) / dpr);
  return true;
}

function drawPane(
  gl: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  viewport: Vector4,
) {
  gl.setViewport(viewport);
  gl.setScissor(viewport);
  gl.render(scene, camera);
  return gl.info.render.triangles > 0;
}

function InspectionScene({
  request,
  contextPane,
  leafPane,
  intersecting,
  failed,
  onPaint,
  onUnavailable,
}: {
  request: PoseRequest;
  contextPane: PaneRef;
  leafPane: PaneRef;
  intersecting: RefObject<boolean>;
  failed: RefObject<boolean>;
  onPaint: (pose: PaintedPose) => void;
  onUnavailable: () => void;
}) {
  const renderer = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const [cameras] = useState(createRoseInspectionCameras);
  const [viewports] = useState(() => ({
    context: new Vector4(),
    leaf: new Vector4(),
  }));
  const applied = useRef<RoseOrganView | null>(null);
  const paintedRequest = useRef<PoseRequest | null>(null);

  const applyView = useCallback((view: RoseOrganView | null) => {
    applied.current = view;
  }, []);

  useLayoutEffect(() => {
    const canvas = renderer.domElement;
    function handleLoss(event: Event) {
      event.preventDefault();
      onUnavailable();
    }
    canvas.addEventListener("webglcontextlost", handleLoss);
    if (renderer.getContext().isContextLost()) onUnavailable();
    return () => canvas.removeEventListener("webglcontextlost", handleLoss);
  }, [renderer, onUnavailable]);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => invalidate());
    observer.observe(contextPane.current!);
    observer.observe(leafPane.current!);
    return () => observer.disconnect();
  }, [contextPane, leafPane, invalidate]);

  // A quick switch back can reach the same SDK bloom without swapping meshes.
  useLayoutEffect(() => {
    invalidate();
  }, [request, invalidate]);

  // One demand frame draws the same installed SDK scene through both cameras.
  // A requested pose or snapshot notification alone does not mean it drew.
  useFrame(({ gl, scene }) => {
    if (!intersecting.current || failed.current) return;
    const view = applied.current;
    if (!view || view.bloom !== request.bloom) return;
    const canvas = gl.domElement;
    if (!canvas.isConnected || !canvas.width || !canvas.height) return;
    const surface = canvas.getBoundingClientRect();
    const dpr = gl.getPixelRatio();
    if (
      !surface.width ||
      !surface.height ||
      !measureViewport(contextPane.current!, canvas, surface, dpr, viewports.context) ||
      !measureViewport(leafPane.current!, canvas, surface, dpr, viewports.leaf)
    ) {
      return;
    }

    fitRoseContext(cameras.context, viewports.context.z / viewports.context.w);
    fitRoseLeaf(cameras.leaf, view, viewports.leaf.z / viewports.leaf.w);
    try {
      // Clear the shared surface to transparent outside the two studio panes.
      gl.setClearColor(0, 0);
      gl.clear();
      gl.setScissorTest(true);
      const contextDrew = drawPane(gl, scene, cameras.context, viewports.context);
      if (failed.current) return;
      const leafDrew = drawPane(gl, scene, cameras.leaf, viewports.leaf);
      if (failed.current) return;
      if (!contextDrew || !leafDrew || gl.getContext().isContextLost()) {
        onUnavailable();
      } else if (paintedRequest.current !== request) {
        paintedRequest.current = request;
        onPaint({ request, view });
      }
    } catch (error) {
      onUnavailable();
      console.warn("The Rose inspection renderer could not draw both panes.", error);
    } finally {
      gl.setScissorTest(false);
    }
  }, 1);

  return (
    <>
      <color attach="background" args={["#eee9e4"]} />
      <hemisphereLight args={["#fff6ea", "#ada9a1", 2]} />
      <directionalLight position={[0.25, 0.6, 0.45]} intensity={2.5} />
      <RoseStudy seed={1234} bloom={request.bloom} onOrganViewChange={applyView} />
    </>
  );
}

function formatPoint(point: readonly [number, number, number]) {
  return point.map((value) => value.toFixed(5)).join(", ");
}

function OrganDetails({ view }: { view: RoseOrganView }) {
  return (
    <details className={styles.details}>
      <summary>Applied organ details</summary>
      <dl>
        <dt>Stem insertion</dt>
        <dd>
          <code>{view.insertion.parentId}</code> at ({formatPoint(view.insertion.point)})
        </dd>
        <dt>Leaf bounds</dt>
        <dd>
          ({formatPoint(view.bounds.min)}) to ({formatPoint(view.bounds.max)})
        </dd>
        <dt>Rachis and leaflets</dt>
        <dd>
          <ul>
            {view.organs.map(({ id, role }) => (
              <li key={id}>
                {role}: <code>{id}</code>
              </li>
            ))}
          </ul>
        </dd>
      </dl>
      <p>
        Coordinates use the cut-root frame (Y up, authored metres, not measured scale).
      </p>
    </details>
  );
}

function InspectionBoard({
  request,
  onRetry,
}: {
  request: PoseRequest;
  onRetry: () => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const contextPane = useRef<HTMLDivElement>(null);
  const leafPane = useRef<HTMLDivElement>(null);
  const intersecting = useRef(false);
  const failed = useRef(false);
  const [visibility, setVisibility] = useState<
    "waiting" | "visible" | "offscreen"
  >("waiting");
  const [unavailable, setUnavailable] = useState(false);
  const [painted, setPainted] = useState<PaintedPose | null>(null);
  const view = !unavailable && painted?.request === request ? painted.view : null;

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        const visible =
          entry.isIntersecting &&
          entry.intersectionRect.width > 0 &&
          entry.intersectionRect.height > 0;
        if (visible === intersecting.current) return;
        intersecting.current = visible;
        setVisibility(visible ? "visible" : "offscreen");
      },
      { threshold: [0, Number.EPSILON] },
    );
    observer.observe(board.current!);
    return () => observer.disconnect();
  }, []);

  const markUnavailable = useCallback(() => {
    if (failed.current) return;
    failed.current = true;
    setUnavailable(true);
  }, []);

  const configureCanvas = useCallback(
    ({ gl }: RootState) => {
      gl.domElement.setAttribute("role", "img");
      gl.domElement.setAttribute(
        "aria-label",
        "3D Rose inspection: full plant and middle compound leaf",
      );

      // Canvas creates and disposes a fresh renderer for each attempt.
      const { debug } = gl;
      const previousShaderError = debug.onShaderError;
      debug.onShaderError = (context, program, vertex, fragment) => {
        markUnavailable();
        if (previousShaderError) {
          previousShaderError.call(debug, context, program, vertex, fragment);
        } else {
          console.warn("The Rose inspection shader program could not link.", {
            program: context.getProgramInfoLog(program),
            vertex: context.getShaderInfoLog(vertex),
            fragment: context.getShaderInfoLog(fragment),
          });
        }
      };
    },
    [markUnavailable],
  );

  return (
    <>
      <p className={styles.status} role="status">
        {unavailable
          ? "The 3D Rose inspection is unavailable. A working WebGL 2 renderer is required."
          : view
            ? "Both views ready."
            : "Preparing both 3D Rose views…"}
      </p>
      {unavailable ? (
        <button className={styles.button} type="button" onClick={onRetry}>
          Try again
        </button>
      ) : null}
      <div className={styles.board} ref={board}>
        <h2 className={styles.contextHeading}>Full plant</h2>
        <div
          className={`${styles.pane} ${styles.contextPane}`}
          ref={contextPane}
          data-testid="rose-organ-context"
        />
        <h2 className={styles.leafHeading}>Middle compound leaf</h2>
        <div
          className={`${styles.pane} ${styles.leafPane}`}
          ref={leafPane}
          data-testid="rose-organ-detail"
        />
        <div
          className={styles.canvas}
          data-testid="rose-organ-canvas"
          data-ready={view !== null}
          data-bloom={view?.bloom}
        >
          {!unavailable && visibility !== "waiting" ? (
            <InspectionBoundary onUnavailable={markUnavailable}>
              <Canvas
                dpr={pixelRatio}
                frameloop={visibility === "visible" ? "demand" : "never"}
                resize={resizeOptions}
                style={canvasStyle}
                onCreated={configureCanvas}
              >
                <InspectionScene
                  request={request}
                  contextPane={contextPane}
                  leafPane={leafPane}
                  intersecting={intersecting}
                  failed={failed}
                  onPaint={setPainted}
                  onUnavailable={markUnavailable}
                />
              </Canvas>
            </InspectionBoundary>
          ) : null}
        </div>
      </div>
      {view ? <OrganDetails view={view} /> : null}
    </>
  );
}

export function RoseOrganInspection() {
  const [request, setRequest] = useState<PoseRequest>({ bloom: 0 });
  const [attempt, setAttempt] = useState(0);
  const selectedControl = useRef<HTMLButtonElement>(null);

  function retry() {
    selectedControl.current?.focus();
    setAttempt((current) => current + 1);
  }

  return (
    <main className={styles.inspection}>
      <header>
        <p className={styles.eyebrow}>Living Colors · Development inspection</p>
        <h1>Rose organ inspection</h1>
        <p>
          One authored Rose (seed 1234) shown whole and at its middle compound
          leaf, including the rachis, five leaflets and stem insertion. The
          foliage stays fixed as the crown changes across three discrete poses.
        </p>
      </header>
      <fieldset className={styles.stages}>
        <legend>Bloom stage</legend>
        <div>
          {stages.map(({ bloom: stage, label }) => (
            <button
              key={stage}
              className={styles.button}
              type="button"
              aria-pressed={request.bloom === stage}
              ref={request.bloom === stage ? selectedControl : undefined}
              onClick={() =>
                setRequest((current) =>
                  current.bloom === stage ? current : { bloom: stage },
                )
              }
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <InspectionBoard key={attempt} request={request} onRetry={retry} />
      <aside className={styles.notes} aria-label="Study limits">
        <p>
          <strong>
            Master / derivative comparison unavailable — no approved paired Rose artifacts
          </strong>
        </p>
        <p>
          Current SDK geometry only. No calibrated physical camera, scale,
          map-resolution data or raw render passes are available for this study.
        </p>
      </aside>
    </main>
  );
}
